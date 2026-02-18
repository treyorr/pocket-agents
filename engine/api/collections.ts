/**
 * Collections service — CRUD for knowledge bases + memory items.
 *
 * Each collection references an embedding model. Files uploaded to a
 * collection are chunked, embedded, and stored as memory_items + vectors.
 *
 * Vector search uses cosine similarity computed in JS over raw BLOB
 * embeddings stored via bun:sqlite.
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

/** Convert Float32Array to Uint8Array for BLOB storage. */
function float32ToBuffer(arr: Float32Array): Uint8Array {
	const copy = new Uint8Array(arr.byteLength);
	copy.set(new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength));
	return copy;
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
	create(input: CreateCollectionInput, dimensions: number): CollectionRow {
		const id = `col_${crypto.randomUUID()}`;
		const now = Date.now();

		return db
			.query(
				`INSERT INTO collections (id, name, description, embedding_model_id, embedding_dimensions, item_count, created_at, updated_at)
				 VALUES (?, ?, ?, ?, ?, 0, ?, ?)
				 RETURNING *`,
			)
			.get(
				id,
				input.name,
				input.description || null,
				input.embedding_model_id,
				dimensions,
				now,
				now,
			) as CollectionRow;
	},

	list(): CollectionRow[] {
		return db
			.query("SELECT * FROM collections ORDER BY created_at DESC")
			.all() as CollectionRow[];
	},

	getById(id: string): CollectionRow | null {
		return (
			(db
				.query("SELECT * FROM collections WHERE id = ?")
				.get(id) as CollectionRow) ?? null
		);
	},

	update(
		id: string,
		data: { name?: string; description?: string },
	): CollectionRow | null {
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
		return (
			(db
				.query(
					`UPDATE collections SET ${fields.join(", ")} WHERE id = ? RETURNING *`,
				)
				.get(...values) as CollectionRow) ?? null
		);
	},

	deleteById(id: string): boolean {
		// Clean up memory_vectors (no FK cascade on a regular table)
		const items = db
			.query("SELECT id FROM memory_items WHERE collection_id = ?")
			.all(id) as { id: number }[];

		if (items.length > 0) {
			const deleteVectors = db.transaction(() => {
				for (const item of items) {
					db.query("DELETE FROM memory_vectors WHERE rowid = ?").run(
						item.id,
					);
				}
			});
			deleteVectors();
		}

		// Get storage paths for physical deletion
		const storagePaths = (
			db
				.query(
					"SELECT storage_path FROM files WHERE collection_id = ?",
				)
				.all(id) as { storage_path: string }[]
		)
			.map((f) => f.storage_path)
			.filter(Boolean);

		const result = db
			.query("DELETE FROM collections WHERE id = ?")
			.run(id);

		// Physical file deletion (async — fire and forget)
		if (result.changes > 0) {
			for (const path of storagePaths) {
				Bun.file(path)
					.delete()
					.then(() => {
						logger.info("Deleted physical file", { path });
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

		return result.changes > 0;
	},

	/** Refresh the item_count from actual memory_items rows. */
	refreshItemCount(collectionId: string): void {
		db.query(
			"UPDATE collections SET item_count = (SELECT COUNT(*) FROM memory_items WHERE collection_id = ?) WHERE id = ?",
		).run(collectionId, collectionId);
	},

	/** List files in a collection. */
	listFiles(collectionId: string): FileRow[] {
		return db
			.query(
				"SELECT * FROM files WHERE collection_id = ? ORDER BY created_at DESC",
			)
			.all(collectionId) as FileRow[];
	},

	/** List memory items in a collection. */
	listItems(
		collectionId: string,
		limit = 100,
		offset = 0,
	): MemoryItemRow[] {
		return db
			.query(
				"SELECT * FROM memory_items WHERE collection_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?",
			)
			.all(collectionId, limit, offset) as MemoryItemRow[];
	},

	/** Delete a file and all its associated memory items + vectors. */
	deleteFile(fileId: string): boolean {
		// Find memory items for this file
		const items = db
			.query("SELECT id FROM memory_items WHERE file_id = ?")
			.all(fileId) as { id: number }[];

		// Delete vectors + items in a transaction
		if (items.length > 0) {
			const deleteItemsAndVectors = db.transaction(() => {
				for (const item of items) {
					db.query("DELETE FROM memory_vectors WHERE rowid = ?").run(
						item.id,
					);
				}
				db.query("DELETE FROM memory_items WHERE file_id = ?").run(fileId);
			});
			deleteItemsAndVectors();
		}

		// Get collection_id and storage_path before deleting
		const fileRow = db
			.query(
				"SELECT collection_id, storage_path FROM files WHERE id = ?",
			)
			.get(fileId) as
			| { collection_id: string; storage_path: string }
			| null;

		// Delete the file record
		const result = db.query("DELETE FROM files WHERE id = ?").run(fileId);

		// Refresh collection item count
		if (fileRow) {
			this.refreshItemCount(fileRow.collection_id);

			// Physical file deletion
			if (fileRow.storage_path) {
				Bun.file(fileRow.storage_path)
					.delete()
					.catch((e) =>
						logger.error("Failed to delete physical file", {
							path: fileRow.storage_path,
							error: e instanceof Error ? e.message : String(e),
						}),
					);
			}
		}

		return result.changes > 0;
	},

	/** Reset a failed file for re-ingestion. */
	resetFileForRetry(fileId: string): FileRow | null {
		return (
			(db
				.query(
					`UPDATE files SET ingestion_status = 'pending', error_message = NULL, chunk_count = 0
				 WHERE id = ? AND ingestion_status = 'failed'
				 RETURNING *`,
				)
				.get(fileId) as FileRow) ?? null
		);
	},

	/**
	 * Insert a memory item + its embedding vector (transactional).
	 * Returns the new memory_item row.
	 */
	insertMemoryItem(
		collectionId: string,
		content: string,
		embedding: Float32Array,
		metadata?: Record<string, unknown>,
		fileId?: string,
	): MemoryItemRow {
		const now = Date.now();
		const metadataJson = metadata ? JSON.stringify(metadata) : null;

		const insertItemAndVector = db.transaction(() => {
			const item = db
				.query(
					`INSERT INTO memory_items (collection_id, content, metadata_json, file_id, created_at)
				 VALUES (?, ?, ?, ?, ?)
				 RETURNING *`,
				)
				.get(
					collectionId,
					content,
					metadataJson,
					fileId || null,
					now,
				) as MemoryItemRow;

			db.query(
				"INSERT INTO memory_vectors (rowid, embedding) VALUES (?, ?)",
			).run(item.id, float32ToBuffer(embedding));

			return item;
		});

		const item = insertItemAndVector();
		this.refreshItemCount(collectionId);
		return item;
	},

	/**
	 * Insert multiple memory items + vectors in a single transaction.
	 * Used by the ingestion pipeline for batch efficiency.
	 */
	insertMemoryItemsBatch(
		collectionId: string,
		items: Array<{
			content: string;
			embedding: Float32Array;
			metadata?: Record<string, unknown>;
			fileId?: string;
		}>,
	): MemoryItemRow[] {
		const now = Date.now();

		const insertAll = db.transaction(() => {
			const results: MemoryItemRow[] = [];
			for (const item of items) {
				const metadataJson = item.metadata
					? JSON.stringify(item.metadata)
					: null;
				const row = db
					.query(
						`INSERT INTO memory_items (collection_id, content, metadata_json, file_id, created_at)
					 VALUES (?, ?, ?, ?, ?)
					 RETURNING *`,
					)
					.get(
						collectionId,
						item.content,
						metadataJson,
						item.fileId || null,
						now,
					) as MemoryItemRow;

				db.query(
					"INSERT INTO memory_vectors (rowid, embedding) VALUES (?, ?)",
				).run(row.id, float32ToBuffer(item.embedding));
				results.push(row);
			}
			return results;
		});

		const results = insertAll();
		this.refreshItemCount(collectionId);
		return results;
	},

	/**
	 * Vector similarity search using cosine similarity.
	 * Loads embeddings for the collection and ranks by similarity in JS.
	 */
	search(
		collectionId: string,
		queryEmbedding: Float32Array,
		k = 5,
	): SearchResult[] {
		const rows = db
			.query(
				`SELECT
					mi.id AS memory_item_id,
					mi.content,
					mi.metadata_json,
					mv.embedding
				 FROM memory_vectors mv
				 INNER JOIN memory_items mi ON mi.id = mv.rowid
				 WHERE mi.collection_id = ?`,
			)
			.all(collectionId) as Array<{
				memory_item_id: number;
				content: string;
				metadata_json: string | null;
				embedding: ArrayBuffer;
			}>;

		const scored = rows.map((row) => {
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
