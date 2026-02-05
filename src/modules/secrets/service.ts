import { randomUUID } from "node:crypto";
import { getConfig } from "../../config";
import { db } from "../../db";
import { encrypt } from "../../utils/crypto";
import type { SecretModel } from "./model";

export abstract class SecretService {
	static async create(data: SecretModel.create) {
		const config = getConfig();
		const id = `secret_${randomUUID()}`;
		const encryptedValue = encrypt(data.value, config.encryptionKey);

		const query = db.prepare(`
			INSERT INTO secrets (id, name, value, description, created_at)
			VALUES (?, ?, ?, ?, ?)
			RETURNING id, name, description, created_at
		`);

		return query.get(
			id,
			data.name,
			encryptedValue,
			data.description || null,
			Date.now(),
		) as any;
	}

	static async list() {
		// We do NOT return the encrypted value in the list
		return db
			.prepare(
				"SELECT id, name, description, created_at FROM secrets ORDER BY created_at DESC",
			)
			.all() as any[];
	}

	static async getById(id: string) {
		return db
			.prepare(
				"SELECT id, name, description, created_at FROM secrets WHERE id = ?",
			)
			.get(id) as any;
	}
}
