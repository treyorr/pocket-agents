import { randomUUID } from "node:crypto";
import { getConfig } from "../../config";
import { db } from "../../db";
import { encrypt } from "../../utils/crypto";
import type { CreateSecretInput, SecretRow } from "./model";

export abstract class SecretService {
	static async create(data: CreateSecretInput): Promise<SecretRow> {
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
		) as SecretRow;
	}

	static async list(): Promise<SecretRow[]> {
		// Never return the encrypted value
		return db
			.prepare(
				"SELECT id, name, description, created_at FROM secrets ORDER BY created_at DESC",
			)
			.all() as SecretRow[];
	}

	static async getById(id: string): Promise<SecretRow | null> {
		return (
			(db
				.prepare(
					"SELECT id, name, description, created_at FROM secrets WHERE id = ?",
				)
				.get(id) as SecretRow) ?? null
		);
	}
}
