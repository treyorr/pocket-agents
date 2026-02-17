/**
 * Collections service — CRUD for knowledge bases + memory items.
 *
 * Each collection references an embedding model. Files uploaded to a
 * collection are chunked, embedded, and stored as memory_items + vectors.
 *
 * Vector search uses cosine similarity computed in JS over raw BLOB
 * embeddings stored via @libsql/client.
 *
 * @module api/collections
 */

import { db } from "../db";
import type {
	CollectionRow,
	CreateCollectionInput,
	FileRow,
	MemoryItemRow,
	SearchResult,
} from "../shared/types";
import { logger } from "../utils/logger";

/** Convert Float32Array to ArrayBuffer for BLOB storage. */
function float32ToBuffer(arr: Float32Array): ArrayBuffer {
	const copy = new Uint8Array(arr.byteLength);
	copy.set(new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength));
	return copy.buffer as ArrayBuffer;
}

/** Convert BLOB (ArrayBuffer) back to Float32Array. */
function bufferToFloat32(buf: ArrayBuffer): Float32Array {
	return new Float32Array(buf);
}

/** Cosine similarity between two Float32Arrays. Returns 0-1 (1 = identical). */
function cosineSimilarity(a: Float32Array, b: Float32Array): number {
	let dot = 0;
	let normA = 0;
	let normB = 0;
	const len = Math.min(a.length, b.length);
	for (let i = 0; i < len; i++) {
		const ai = a[i] as number;
		const bi = b[i] as number;
		dot += ai * bi;
		normA += ai * ai;
		normB += bi * bi;
	}
	const denom = Math.sqrt(normA) * Math.sqrt(normB);
	return denom === 0 ? 0 : dot / denom;
}

export const CollectionService = {
	async create(
		input: CreateCollectionInput,
		dimensions: number,
	): Promise<CollectionRow> {
		const id = `col_${crypto.randomUUID()}`;
		const now = Date.now();

		const result = await db.execute({
			sql: `INSERT INTO collections (id, name, description, embedding_model_id, embedding_dimensions, item_count, created_at, updated_at)
				 VALUES (?, ?, ?, ?, ?, 0, ?, ?)
				 RETURNING *`,
			args: [
				id,
				input.name,
				input.description || null,
				input.embedding_model_id,
				dimensions,
				now,
				now,
			],
		});
		return result.rows[0] as unknown as CollectionRow;
	},

	async list(): Promise<CollectionRow[]> {
		const result = await db.execute(
			"SELECT * FROM collections ORDER BY created_at DESC",
		);
		return result.rows as unknown as CollectionRow[];
	},

	async getById(id: string): Promise<CollectionRow | null> {
		const result = await db.execute({
			sql: "SELECT * FROM collections WHERE id = ?",
			args: [id],
		});
		return (result.rows[0] as unknown as CollectionRow) ?? null;
	},

	async update(
		id: string,
		data: { name?: string; description?: string },
	): Promise<CollectionRow | null> {
		const fields: string[] = [];
		const values: (string | number | null)[] = [];
		if (data.name !== undefined) {
			fields.push("name = ?");
			values.push(data.name);
		}
		if (data.description !== undefined) {
			fields.push("description = ?");
			values.push(data.description || null);
		}
		if (fields.length === 0) return this.getById(id);
		fields.push("updated_at = ?");
		values.push(Date.now());
		values.push(id);
		const result = await db.execute({
			sql: `UPDATE collections SET ${fields.join(", ")} WHERE id = ? RETURNING *`,
			args: values,
		});
		return (result.rows[0] as unknown as CollectionRow) ?? null;
	},

	async deleteById(id: string): Promise<boolean> {
		// Clean up memory_vectors (no FK cascade on a regular table)
		const itemsResult = await db.execute({
			sql: "SELECT id FROM memory_items WHERE collection_id = ?",
			args: [id],
		});
		const items = itemsResult.rows as unknown as { id: number }[];

		if (items.length > 0) {
			const tx = await db.transaction("write");
			try {
				for (const item of items) {
					await tx.execute({
						sql: "DELETE FROM memory_vectors WHERE rowid = ?",
						args: [item.id],
					});
				}
				await tx.commit();
			} catch {
				await tx.rollback();
			}
		}

		// Get storage paths for physical deletion
		const filesResult = await db.execute({
			sql: "SELECT storage_path FROM files WHERE collection_id = ?",
			args: [id],
		});
		const storagePaths = (
			filesResult.rows as unknown as { storage_path: string }[]
		)
			.map((f) => f.storage_path)
			.filter(Boolean);

		const result = await db.execute({
			sql: "DELETE FROM collections WHERE id = ?",
			args: [id],
		});

		// Physical file deletion
		if (result.rowsAffected > 0) {
			for (const path of storagePaths) {
				await Bun.file(path)
					.delete()
					.then(() => {
						logger.info("Deleted physical file", {
							path,
						});
					})
					.catch((e) =>
						logger.error(
							"Failed to delete physical file during collection deletion",
							{
								path,
								error: e instanceof Error ? e.message : String(e),
							},
						),
					);
			}
		}

		return result.rowsAffected > 0;
	},

	/** Refresh the item_count from actual memory_items rows. */
	async refreshItemCount(collectionId: string): Promise<void> {
		await db.execute({
			sql: "UPDATE collections SET item_count = (SELECT COUNT(*) FROM memory_items WHERE collection_id = ?) WHERE id = ?",
			args: [collectionId, collectionId],
		});
	},

	/** List files in a collection. */
	async listFiles(collectionId: string): Promise<FileRow[]> {
		const result = await db.execute({
			sql: "SELECT * FROM files WHERE collection_id = ? ORDER BY created_at DESC",
			args: [collectionId],
		});
		return result.rows as unknown as FileRow[];
	},

	/** List memory items in a collection. */
	async listItems(
		collectionId: string,
		limit = 100,
		offset = 0,
	): Promise<MemoryItemRow[]> {
		const result = await db.execute({
			sql: "SELECT * FROM memory_items WHERE collection_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?",
			args: [collectionId, limit, offset],
		});
		return result.rows as unknown as MemoryItemRow[];
	},

	/** Delete a file and all its associated memory items + vectors. */
	async deleteFile(fileId: string): Promise<boolean> {
		// Find memory items for this file
		const itemsResult = await db.execute({
			sql: "SELECT id FROM memory_items WHERE file_id = ?",
			args: [fileId],
		});
		const items = itemsResult.rows as unknown as { id: number }[];

		// Delete vectors + items in a transaction
		if (items.length > 0) {
			const tx = await db.transaction("write");
			try {
				for (const item of items) {
					await tx.execute({
						sql: "DELETE FROM memory_vectors WHERE rowid = ?",
						args: [item.id],
					});
				}
				await tx.execute({
					sql: "DELETE FROM memory_items WHERE file_id = ?",
					args: [fileId],
				});
				await tx.commit();
			} catch {
				await tx.rollback();
			}
		}

		// Get collection_id and storage_path before deleting
		const fileResult = await db.execute({
			sql: "SELECT collection_id, storage_path FROM files WHERE id = ?",
			args: [fileId],
		});
		const fileRow = fileResult.rows[0] as unknown as
			| { collection_id: string; storage_path: string }
			| undefined;

		// Delete the file record
		const result = await db.execute({
			sql: "DELETE FROM files WHERE id = ?",
			args: [fileId],
		});

		// Refresh collection item count
		if (fileRow) {
			await this.refreshItemCount(fileRow.collection_id);

			// Physical file deletion
			if (fileRow.storage_path) {
				await Bun.file(fileRow.storage_path)
					.delete()
					.catch((e) =>
						logger.error("Failed to delete physical file", {
							path: fileRow.storage_path,
							error: e instanceof Error ? e.message : String(e),
						}),
					);
			}
		}

		return result.rowsAffected > 0;
	},

	/** Reset a failed file for re-ingestion. */
	async resetFileForRetry(fileId: string): Promise<FileRow | null> {
		const result = await db.execute({
			sql: `UPDATE files SET ingestion_status = 'pending', error_message = NULL, chunk_count = 0
				 WHERE id = ? AND ingestion_status = 'failed'
				 RETURNING *`,
			args: [fileId],
		});
		return (result.rows[0] as unknown as FileRow) ?? null;
	},

	/**
	 * Insert a memory item + its embedding vector (transactional).
	 * Returns the new memory_item row.
	 */
	async insertMemoryItem(
		collectionId: string,
		content: string,
		embedding: Float32Array,
		metadata?: Record<string, unknown>,
		fileId?: string,
	): Promise<MemoryItemRow> {
		const now = Date.now();
		const metadataJson = metadata ? JSON.stringify(metadata) : null;

		const tx = await db.transaction("write");
		try {
			const itemResult = await tx.execute({
				sql: `INSERT INTO memory_items (collection_id, content, metadata_json, file_id, created_at)
				 VALUES (?, ?, ?, ?, ?)
				 RETURNING *`,
				args: [collectionId, content, metadataJson, fileId || null, now],
			});
			const item = itemResult.rows[0] as unknown as MemoryItemRow;

			await tx.execute({
				sql: "INSERT INTO memory_vectors (rowid, embedding) VALUES (?, ?)",
				args: [item.id, float32ToBuffer(embedding)],
			});

			await tx.commit();
			await this.refreshItemCount(collectionId);
			return item;
		} catch (e) {
			await tx.rollback();
			throw e;
		}
	},

	/**
	 * Insert multiple memory items + vectors in a single transaction.
	 * Used by the ingestion pipeline for batch efficiency.
	 */
	async insertMemoryItemsBatch(
		collectionId: string,
		items: Array<{
			content: string;
			embedding: Float32Array;
			metadata?: Record<string, unknown>;
			fileId?: string;
		}>,
	): Promise<MemoryItemRow[]> {
		const now = Date.now();
		const results: MemoryItemRow[] = [];

		const tx = await db.transaction("write");
		try {
			for (const item of items) {
				const metadataJson = item.metadata
					? JSON.stringify(item.metadata)
					: null;
				const itemResult = await tx.execute({
					sql: `INSERT INTO memory_items (collection_id, content, metadata_json, file_id, created_at)
					 VALUES (?, ?, ?, ?, ?)
					 RETURNING *`,
					args: [
						collectionId,
						item.content,
						metadataJson,
						item.fileId || null,
						now,
					],
				});
				const row = itemResult.rows[0] as unknown as MemoryItemRow;

				await tx.execute({
					sql: "INSERT INTO memory_vectors (rowid, embedding) VALUES (?, ?)",
					args: [row.id, float32ToBuffer(item.embedding)],
				});
				results.push(row);
			}
			await tx.commit();
		} catch (e) {
			await tx.rollback();
			throw e;
		}

		await this.refreshItemCount(collectionId);
		return results;
	},

	/**
	 * Vector similarity search using cosine similarity.
	 * Loads embeddings for the collection and ranks by similarity in JS.
	 */
	async search(
		collectionId: string,
		queryEmbedding: Float32Array,
		k = 5,
	): Promise<SearchResult[]> {
		const result = await db.execute({
			sql: `SELECT
					mi.id AS memory_item_id,
					mi.content,
					mi.metadata_json,
					mv.embedding
				 FROM memory_vectors mv
				 INNER JOIN memory_items mi ON mi.id = mv.rowid
				 WHERE mi.collection_id = ?`,
			args: [collectionId],
		});

		const scored = (
			result.rows as unknown as Array<{
				memory_item_id: number;
				content: string;
				metadata_json: string | null;
				embedding: ArrayBuffer;
			}>
		).map((row) => {
			const embeddingVec = bufferToFloat32(row.embedding);
			const score = cosineSimilarity(queryEmbedding, embeddingVec);
			return {
				memory_item_id: row.memory_item_id,
				content: row.content,
				score,
				metadata: row.metadata_json ? JSON.parse(row.metadata_json) : null,
			};
		});

		// Sort by score descending (highest similarity first) and take top k
		scored.sort((a, b) => b.score - a.score);
		return scored.slice(0, k);
	},
};
