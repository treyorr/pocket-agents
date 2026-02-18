/**
 * Models service layer — CRUD operations for registered LLM configurations.
 * Route handlers in engine/server/routes.ts wire HTTP to these methods.
 *
 * @module api/models
 */

import { randomUUID } from "node:crypto";
import { db } from "../db";
import type { CreateModelInput, ModelRow } from "../shared/types";

// ── Service ─────────────────────────────────────────────────

export const ModelService = {
	create(data: CreateModelInput): ModelRow {
		const id = `model_${randomUUID()}`;
		return db
			.query(
				`INSERT INTO models (id, name, provider, type, provider_key_id, config_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      RETURNING *`,
			)
			.get(
				id,
				data.name,
				data.provider,
				data.type,
				data.provider_key_id || null,
				data.config ? JSON.stringify(data.config) : null,
				Date.now(),
			) as ModelRow;
	},

	list(): ModelRow[] {
		return db
			.query("SELECT * FROM models ORDER BY created_at DESC")
			.all() as ModelRow[];
	},

	getById(id: string): ModelRow | null {
		return (
			(db.query("SELECT * FROM models WHERE id = ?").get(id) as ModelRow) ??
			null
		);
	},

	deleteById(id: string): boolean {
		const result = db.query("DELETE FROM models WHERE id = ?").run(id);
		return result.changes > 0;
	},

	getUsage(id: string): { agents: string[]; collections: string[] } {
		const agentRows = db
			.query("SELECT name FROM agents WHERE chat_model_id = ?")
			.all(id) as { name: string }[];
		const collectionRows = db
			.query("SELECT name FROM collections WHERE embedding_model_id = ?")
			.all(id) as { name: string }[];

		return {
			agents: agentRows.map((r) => r.name),
			collections: collectionRows.map((r) => r.name),
		};
	},
};
