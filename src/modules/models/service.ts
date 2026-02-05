import { randomUUID } from "node:crypto";
import { db } from "../../db";
import type { CreateModelInput, ModelRow } from "./model";

export abstract class ModelService {
	static async create(data: CreateModelInput): Promise<ModelRow> {
		const id = `model_${randomUUID()}`;
		const query = db.prepare(`
			INSERT INTO models (id, name, provider, type, config_json, created_at)
			VALUES (?, ?, ?, ?, ?, ?)
			RETURNING *
		`);

		return query.get(
			id,
			data.name,
			data.provider,
			data.type,
			data.config ? JSON.stringify(data.config) : null,
			Date.now(),
		) as ModelRow;
	}

	static async list(): Promise<ModelRow[]> {
		return db
			.prepare("SELECT * FROM models ORDER BY created_at DESC")
			.all() as ModelRow[];
	}

	static async getById(id: string): Promise<ModelRow | null> {
		return (
			(db.prepare("SELECT * FROM models WHERE id = ?").get(id) as ModelRow) ??
			null
		);
	}
}
