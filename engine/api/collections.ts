/**
 * Collections service — CRUD for knowledge bases + memory items.
 *
 * Each collection references an embedding model. Files uploaded to a
 * collection are chunked, embedded, and stored as memory_items + vectors.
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

export const CollectionService = {
	create(input: CreateCollectionInput, dimensions: number): CollectionRow {
		const id = `col_${crypto.randomUUID()}`;
		const now = Date.now();

		return db
			.prepare(
				`INSERT INTO collections (id, name, description, embedding_model_id, embedding_dimensions, item_count, created_at)
				 VALUES (?, ?, ?, ?, ?, 0, ?)
				 RETURNING *`,
			)
			.get(
				id,
				input.name,
				input.description || null,
				input.embedding_model_id,
				dimensions,
				now,
			) as CollectionRow;
	},

	list(): CollectionRow[] {
		return db
			.prepare("SELECT * FROM collections ORDER BY created_at DESC")
			.all() as CollectionRow[];
	},

	getById(id: string): CollectionRow | null {
		return (
			(db
				.prepare("SELECT * FROM collections WHERE id = ?")
				.get(id) as CollectionRow) ?? null
		);
	},

	deleteById(id: string): boolean {
		// CASCADE will clean up memory_items and files
		// But we need to manually clean memory_vectors (virtual table, no FK cascade)
		const items = db
			.prepare("SELECT id FROM memory_items WHERE collection_id = ?")
			.all(id) as { id: number }[];

		if (items.length > 0) {
			const deleteVec = db.prepare(
				"DELETE FROM memory_vectors WHERE rowid = ?",
			);
			const deleteAll = db.transaction(() => {
				for (const item of items) {
					deleteVec.run(BigInt(item.id));
				}
			});
			deleteAll();
		}

		return (
			db.prepare("DELETE FROM collections WHERE id = ?").run(id).changes > 0
		);
	},

	/** Refresh the item_count from actual memory_items rows. */
	refreshItemCount(collectionId: string): void {
		db.prepare(
			"UPDATE collections SET item_count = (SELECT COUNT(*) FROM memory_items WHERE collection_id = ?) WHERE id = ?",
		).run(collectionId, collectionId);
	},

	/** List files in a collection. */
	listFiles(collectionId: string): FileRow[] {
		return db
			.prepare(
				"SELECT * FROM files WHERE collection_id = ? ORDER BY created_at DESC",
			)
			.all(collectionId) as FileRow[];
	},

	/** List memory items in a collection. */
	listItems(collectionId: string, limit = 100, offset = 0): MemoryItemRow[] {
		return db
			.prepare(
				"SELECT * FROM memory_items WHERE collection_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?",
			)
			.all(collectionId, limit, offset) as MemoryItemRow[];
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

		const item = db
			.prepare(
				`INSERT INTO memory_items (collection_id, content, metadata_json, file_id, created_at)
				 VALUES (?, ?, ?, ?, ?)
				 RETURNING *`,
			)
			.get(collectionId, content, metadataJson, fileId || null, now) as MemoryItemRow;

		// Insert corresponding vector — rowid must match memory_items.id
		db.prepare(
			"INSERT INTO memory_vectors (rowid, embedding) VALUES (?, vec_f32(?))",
		).run(BigInt(item.id), embedding);

		// Update collection item count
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
		const insertItem = db.prepare(
			`INSERT INTO memory_items (collection_id, content, metadata_json, file_id, created_at)
			 VALUES (?, ?, ?, ?, ?)
			 RETURNING *`,
		);
		const insertVec = db.prepare(
			"INSERT INTO memory_vectors (rowid, embedding) VALUES (?, vec_f32(?))",
		);

		const results: MemoryItemRow[] = [];

		const batchInsert = db.transaction(() => {
			for (const item of items) {
				const metadataJson = item.metadata
					? JSON.stringify(item.metadata)
					: null;
				const row = insertItem.get(
					collectionId,
					item.content,
					metadataJson,
					item.fileId || null,
					now,
				) as MemoryItemRow;
				insertVec.run(BigInt(row.id), item.embedding);
				results.push(row);
			}
		});
		batchInsert();

		this.refreshItemCount(collectionId);
		return results;
	},

	/**
	 * Vector similarity search using sqlite-vec MATCH.
	 * Embeds the query externally, then searches the vector table.
	 */
	search(
		collectionId: string,
		queryEmbedding: Float32Array,
		k = 5,
	): SearchResult[] {
		// Join memory_vectors with memory_items to filter by collection
		// and return content + metadata alongside distance scores
		const rows = db
			.prepare(
				`SELECT
					mi.id AS memory_item_id,
					mi.content,
					mi.metadata_json,
					mv.distance
				 FROM memory_vectors mv
				 INNER JOIN memory_items mi ON mi.id = mv.rowid
				 WHERE mv.embedding MATCH ?
				   AND mi.collection_id = ?
				 ORDER BY mv.distance
				 LIMIT ?`,
			)
			.all(queryEmbedding, collectionId, k) as Array<{
			memory_item_id: number;
			content: string;
			metadata_json: string | null;
			distance: number;
		}>;

		return rows.map((row) => ({
			memory_item_id: row.memory_item_id,
			content: row.content,
			score: 1 - row.distance, // Convert distance → similarity (0-1)
			metadata: row.metadata_json ? JSON.parse(row.metadata_json) : null,
		}));
	},
};
