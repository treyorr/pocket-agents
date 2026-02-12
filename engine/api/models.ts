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
	async create(data: CreateModelInput): Promise<ModelRow> {
		const id = `model_${randomUUID()}`;
		const result = await db.execute({
			sql: `INSERT INTO models (id, name, provider, type, provider_key_id, config_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      RETURNING *`,
			args: [
				id,
				data.name,
				data.provider,
				data.type,
				data.provider_key_id || null,
				data.config ? JSON.stringify(data.config) : null,
				Date.now(),
			],
		});
		return result.rows[0] as unknown as ModelRow;
	},

	async list(): Promise<ModelRow[]> {
		const result = await db.execute(
			"SELECT * FROM models ORDER BY created_at DESC",
		);
		return result.rows as unknown as ModelRow[];
	},

	async getById(id: string): Promise<ModelRow | null> {
		const result = await db.execute({
			sql: "SELECT * FROM models WHERE id = ?",
			args: [id],
		});
		return (result.rows[0] as unknown as ModelRow) ?? null;
	},

	async deleteById(id: string): Promise<boolean> {
		const result = await db.execute({
			sql: "DELETE FROM models WHERE id = ?",
			args: [id],
		});
		return result.rowsAffected > 0;
	},

	async getUsage(
		id: string,
	): Promise<{ agents: string[]; collections: string[] }> {
		const agentResults = await db.execute({
			sql: "SELECT name FROM agents WHERE chat_model_id = ?",
			args: [id],
		});
		const collectionResults = await db.execute({
			sql: "SELECT name FROM collections WHERE embedding_model_id = ?",
			args: [id],
		});

		return {
			agents: agentResults.rows.map((r) => r.name as string),
			collections: collectionResults.rows.map((r) => r.name as string),
		};
	},
};
