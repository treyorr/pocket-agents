/**
 * Ingestion pipeline — chunk → embed → store.
 *
 * Takes an uploaded file, reads its content, splits into chunks,
 * generates embeddings, and inserts into memory_items + memory_vectors.
 *
 * Currently supports: csv, json, md, pdf, docx, txt, html, png, jpg, jpeg, pptx
 * Runs synchronously in-process (no job queue for v1).
 *
 * @module runtime/ingestion
 */

import { type Chunk, extractFile } from "@kreuzberg/node";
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
		// 1. Read file content & Split into chunks using Kreuzberg
		const chunkSize = options?.chunkSize ?? DEFAULT_CHUNK_SIZE;
		const chunkOverlap = options?.chunkOverlap ?? DEFAULT_CHUNK_OVERLAP;

		const result = await extractFile(file.storage_path, file.mime_type, {
			chunking: {
				maxChars: chunkSize,
				maxOverlap: chunkOverlap,
			},
		});

		// Map Kreuzberg chunks to strings.
		const extractedChunks = (result.chunks ?? []) as Array<Chunk | string>;
		const chunks: string[] = extractedChunks.map((chunk) =>
			typeof chunk === "string" ? chunk : chunk.content,
		);

		// If no chunks but we have content, treat content as one chunk
		if (chunks.length === 0 && result.content.trim()) {
			chunks.push(result.content.trim());
		}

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
				...result.metadata,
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
