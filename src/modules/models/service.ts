import { randomUUID } from "node:crypto";
import { db } from "../../db";
import type { ModelModel } from "./model";

export abstract class ModelService {
	static async create(data: ModelModel.create) {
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
		) as any;
	}

	static async list() {
		return db
			.prepare("SELECT * FROM models ORDER BY created_at DESC")
			.all() as any[];
	}

	static async getById(id: string) {
		return db.prepare("SELECT * FROM models WHERE id = ?").get(id) as any;
	}
}
