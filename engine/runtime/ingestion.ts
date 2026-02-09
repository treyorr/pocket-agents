/**
 * Ingestion pipeline — chunk → embed → store.
 *
 * Takes an uploaded file, reads its content, splits into chunks,
 * generates embeddings, and inserts into memory_items + memory_vectors.
 *
 * Currently supports: plain text, markdown, JSON, CSV.
 * Runs synchronously in-process (no job queue for v1).
 *
 * @module runtime/ingestion
 */

import { CollectionService } from "../api/collections";
import { db } from "../db";
import type { FileRow } from "../shared/types";
import { logger } from "../utils/logger";
import { embed } from "./embeddings";

/** Default chunk size in characters (roughly ~500 tokens). */
const DEFAULT_CHUNK_SIZE = 2000;
/** Overlap between chunks to preserve context at boundaries. */
const DEFAULT_CHUNK_OVERLAP = 200;
/** Max texts per embedding API call (avoid hitting rate limits). */
const EMBED_BATCH_SIZE = 50;

export interface IngestOptions {
	chunkSize?: number;
	chunkOverlap?: number;
}

/**
 * Run the full ingestion pipeline for a file.
 * Updates the file's ingestion_status as it progresses.
 */
export async function ingestFile(
	fileId: string,
	embeddingModelId: string,
	options?: IngestOptions,
): Promise<void> {
	const fileResult = await db.execute({
		sql: "SELECT * FROM files WHERE id = ?",
		args: [fileId],
	});
	const file = (fileResult.rows[0] as unknown as FileRow) ?? null;

	if (!file) throw new Error(`File not found: ${fileId}`);

	// Mark as processing
	await db.execute({
		sql: "UPDATE files SET ingestion_status = 'processing' WHERE id = ?",
		args: [fileId],
	});

	try {
		// 1. Read file content
		const content = await readFileContent(file);
		if (!content.trim()) {
			throw new Error("File is empty or unreadable");
		}

		// 2. Split into chunks
		const chunkSize = options?.chunkSize ?? DEFAULT_CHUNK_SIZE;
		const chunkOverlap = options?.chunkOverlap ?? DEFAULT_CHUNK_OVERLAP;
		const chunks = chunkText(content, chunkSize, chunkOverlap);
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
			const result = await embed(embeddingModelId, batch);
			allEmbeddings.push(...result.embeddings);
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
		await CollectionService.insertMemoryItemsBatch(file.collection_id, items);

		// 5. Mark as completed
		await db.execute({
			sql: "UPDATE files SET ingestion_status = 'completed', chunk_count = ? WHERE id = ?",
			args: [chunks.length, fileId],
		});

		logger.info("File ingestion completed", {
			fileId,
			filename: file.filename,
			chunks: chunks.length,
		});
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		await db.execute({
			sql: "UPDATE files SET ingestion_status = 'failed', error_message = ? WHERE id = ?",
			args: [msg, fileId],
		});
		logger.error("File ingestion failed", { fileId, error: msg });
		throw e;
	}
}

/** Read the text content of an uploaded file from disk. */
async function readFileContent(file: FileRow): Promise<string> {
	const bunFile = Bun.file(file.storage_path);
	if (!(await bunFile.exists())) {
		throw new Error(`File not found on disk: ${file.storage_path}`);
	}

	const mime = file.mime_type.toLowerCase();

	// Text-based formats: read directly
	if (
		mime.startsWith("text/") ||
		mime === "application/json" ||
		mime === "application/csv" ||
		mime === "application/xml"
	) {
		return bunFile.text();
	}

	// Markdown often comes as application/octet-stream
	if (
		file.filename.endsWith(".md") ||
		file.filename.endsWith(".markdown") ||
		file.filename.endsWith(".txt")
	) {
		return bunFile.text();
	}

	throw new Error(
		`Unsupported file type for ingestion: ${mime} (${file.filename}). ` +
			"Supported: text/*, .md, .txt, .json, .csv, .xml",
	);
}

/**
 * Split text into overlapping chunks.
 * Tries to split on paragraph boundaries (double newline), falling back
 * to sentence boundaries (period + space), then hard character splits.
 */
export function chunkText(
	text: string,
	maxChunkSize: number,
	overlap: number,
): string[] {
	if (text.length <= maxChunkSize) {
		return [text.trim()];
	}

	const chunks: string[] = [];
	let start = 0;

	while (start < text.length) {
		const end = start + maxChunkSize;

		if (end >= text.length) {
			// Last chunk — take the rest
			chunks.push(text.slice(start).trim());
			break;
		}

		// Try to find a natural break point near the end
		let breakPoint = findBreakPoint(text, start, end);
		if (breakPoint <= start) {
			// No good break point — hard split at maxChunkSize
			breakPoint = end;
		}

		const chunk = text.slice(start, breakPoint).trim();
		if (chunk) {
			chunks.push(chunk);
		}

		// Move start forward, accounting for overlap
		start = breakPoint - overlap;
		if (start <= (chunks.length > 0 ? start : 0)) {
			start = breakPoint; // Avoid infinite loop
		}
	}

	return chunks.filter((c) => c.length > 0);
}

/** Find a natural break point (paragraph > sentence > word) near the target position. */
function findBreakPoint(text: string, start: number, end: number): number {
	const searchWindow = text.slice(start, end);

	// Prefer paragraph break (double newline)
	const paraBreak = searchWindow.lastIndexOf("\n\n");
	if (paraBreak > searchWindow.length * 0.3) {
		return start + paraBreak + 2;
	}

	// Try sentence break (. followed by space or newline)
	const sentenceRegex = /[.!?]\s/g;
	let lastSentenceEnd = -1;
	let match: RegExpExecArray | null;
	while (true) {
		match = sentenceRegex.exec(searchWindow);
		if (match === null) break;
		if (match.index > searchWindow.length * 0.3) {
			lastSentenceEnd = match.index + match[0].length;
		}
	}
	if (lastSentenceEnd > 0) {
		return start + lastSentenceEnd;
	}

	// Fall back to word break (space)
	const wordBreak = searchWindow.lastIndexOf(" ");
	if (wordBreak > searchWindow.length * 0.3) {
		return start + wordBreak + 1;
	}

	return end;
}
