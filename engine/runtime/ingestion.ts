/**
 * Ingestion pipeline — extract → chunk → embed → store.
 *
 * Pure-JS implementation: no native bindings, compiles into single binary.
 *
 * Supported formats:
 *   txt, md, csv, json  — Bun.file().text() (raw read)
 *   html                — Bun.file().text() + strip tags
 *   pdf                 — unpdf (serverless PDF.js bundle, no DOM globals needed)
 *   docx                — mammoth (DOCX → HTML → strip tags)
 *
 * @module runtime/ingestion
 */

import * as mammoth from "mammoth";
import { extractText as extractPdfText } from "unpdf";
import { CollectionService } from "../api/collections";
import { db } from "../db";
import type { FileRow } from "../shared/types";
import { logger } from "../utils/logger";
import { embed } from "./embeddings";

/** Default chunk size in characters (roughly ~500 tokens at 4 chars/token). */
const DEFAULT_CHUNK_SIZE = 2000;
/** Overlap between chunks to preserve context at boundaries. */
const DEFAULT_CHUNK_OVERLAP = 200;
/** Max texts per embedding API call. */
const EMBED_BATCH_SIZE = 50;

export interface IngestOptions {
	chunkSize?: number;
	chunkOverlap?: number;
}

// ---------------------------------------------------------------------------
// Chunker
// ---------------------------------------------------------------------------

/**
 * Split text into overlapping character-based chunks.
 * Tries to split on paragraph/newline boundaries within a tolerance window
 * so chunks don't cut mid-sentence when possible.
 */
function chunkText(text: string, maxChars: number, overlap: number): string[] {
	const chunks: string[] = [];
	let start = 0;

	while (start < text.length) {
		let end = Math.min(start + maxChars, text.length);

		// Try to split on a paragraph or newline within the last 20% of the window
		if (end < text.length) {
			const searchFrom = start + Math.floor(maxChars * 0.8);
			const paraBreak = text.lastIndexOf("\n\n", end);
			const lineBreak = text.lastIndexOf("\n", end);
			const softBreak =
				paraBreak >= searchFrom
					? paraBreak
					: lineBreak >= searchFrom
						? lineBreak
						: -1;
			if (softBreak !== -1) end = softBreak + 1;
		}

		const chunk = text.slice(start, end).trim();
		if (chunk) chunks.push(chunk);
		start = end - overlap;
		if (start <= 0 && end >= text.length) break;
		if (start < 0) start = 0;
	}

	return chunks;
}

// ---------------------------------------------------------------------------
// Text extractors
// ---------------------------------------------------------------------------

/** Strip HTML/XML tags and collapse whitespace. */
function stripTags(html: string): string {
	return html
		.replace(/<style[^>]*>[\s\S]*?<\/style>/gi, " ")
		.replace(/<script[^>]*>[\s\S]*?<\/script>/gi, " ")
		.replace(/<[^>]+>/g, " ")
		.replace(/&nbsp;/gi, " ")
		.replace(/&amp;/gi, "&")
		.replace(/&lt;/gi, "<")
		.replace(/&gt;/gi, ">")
		.replace(/&quot;/gi, '"')
		.replace(/\s{2,}/g, " ")
		.trim();
}

/** Extract plain text from a PDF using unpdf (serverless PDF.js bundle). */
async function extractPdf(filePath: string): Promise<string> {
	const data = await Bun.file(filePath).arrayBuffer();
	const { text } = await extractPdfText(new Uint8Array(data), {
		mergePages: true,
	});
	return text;
}

/** Extract plain text from a DOCX via mammoth → HTML → strip tags. */
async function extractDocx(filePath: string): Promise<string> {
	const buffer = await Bun.file(filePath).arrayBuffer();
	// mammoth expects a Node Buffer — Bun's Buffer is compatible
	const result = await mammoth.convertToHtml({
		buffer: Buffer.from(buffer),
	});
	return stripTags(result.value);
}

/**
 * Dispatch to the right extractor based on MIME type.
 * Falls back to raw text read for unrecognised types.
 */
async function extractText(
	filePath: string,
	mimeType: string,
): Promise<string> {
	switch (mimeType) {
		case "application/pdf":
			return extractPdf(filePath);
		case "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
		case "application/msword":
			return extractDocx(filePath);
		case "text/html":
		case "application/xhtml+xml": {
			const raw = await Bun.file(filePath).text();
			return stripTags(raw);
		}
		case "application/json": {
			// Pretty-print JSON so keys/values become searchable prose
			const raw = await Bun.file(filePath).text();
			try {
				return JSON.stringify(JSON.parse(raw), null, 2);
			} catch {
				return raw;
			}
		}
		default:
			// txt, md, csv, tsv, and anything else readable as text
			return Bun.file(filePath).text();
	}
}

// ---------------------------------------------------------------------------
// Pipeline
// ---------------------------------------------------------------------------

/**
 * Run the full ingestion pipeline for a file.
 * Updates the file's ingestion_status as it progresses.
 */
export async function ingestFile(
	fileId: string,
	embeddingModelId: string,
	options?: IngestOptions,
): Promise<void> {
	const file =
		(db.query("SELECT * FROM files WHERE id = ?").get(fileId) as FileRow) ??
		null;

	if (!file) throw new Error(`File not found: ${fileId}`);

	// Mark as processing
	db.query("UPDATE files SET ingestion_status = 'processing' WHERE id = ?").run(
		fileId,
	);

	try {
		const chunkSize = options?.chunkSize ?? DEFAULT_CHUNK_SIZE;
		const chunkOverlap = options?.chunkOverlap ?? DEFAULT_CHUNK_OVERLAP;

		// 1. Extract text from file
		const text = await extractText(file.storage_path, file.mime_type);

		if (!text.trim()) {
			throw new Error("No text content extracted from file");
		}

		// 2. Split into chunks
		const chunks = chunkText(text, chunkSize, chunkOverlap);

		logger.info("File chunked", {
			fileId,
			filename: file.filename,
			chunks: chunks.length,
		});

		if (chunks.length === 0) {
			throw new Error("No chunks produced from file content");
		}

		// 3. Embed chunks in batches
		const allEmbeddings: Float32Array[] = [];
		for (let i = 0; i < chunks.length; i += EMBED_BATCH_SIZE) {
			const batch = chunks.slice(i, i + EMBED_BATCH_SIZE);
			const embedResult = await embed(embeddingModelId, batch);
			allEmbeddings.push(...embedResult.embeddings);
		}

		// 4. Store chunks + vectors
		const items = chunks.map((chunk, i) => ({
			content: chunk,
			embedding: allEmbeddings[i] as Float32Array,
			metadata: {
				source_file: file.filename,
				file_id: file.id,
				chunk_index: i,
				total_chunks: chunks.length,
			},
			fileId: file.id,
		}));
		CollectionService.insertMemoryItemsBatch(file.collection_id, items);

		// 5. Mark as completed
		db.query(
			"UPDATE files SET ingestion_status = 'completed', chunk_count = ? WHERE id = ?",
		).run(chunks.length, fileId);

		logger.info("File ingestion completed", {
			fileId,
			filename: file.filename,
			chunks: chunks.length,
		});
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		db.query(
			"UPDATE files SET ingestion_status = 'failed', error_message = ? WHERE id = ?",
		).run(msg, fileId);
		logger.error("File ingestion failed", { fileId, error: msg });
		throw e;
	}
}
