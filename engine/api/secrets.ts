/**
 * Secrets service layer — encrypted API key storage.
 * Route handlers in engine/server/routes.ts wire HTTP to these methods.
 *
 * @module api/secrets
 */

import { randomUUID } from "node:crypto";
import { getConfig } from "../config";
import { db } from "../db";
import type { CreateSecretInput, SecretRow } from "../shared/types";
import { decrypt, encrypt } from "../utils/crypto";

// ── Service ─────────────────────────────────────────────────

export const SecretService = {
	async create(data: CreateSecretInput): Promise<SecretRow> {
		const config = getConfig();
		const id = `secret_${randomUUID()}`;
		const encryptedValue = encrypt(data.value, config.encryptionKey);

		const result = await db.execute({
			sql: `INSERT INTO secrets (id, name, value, description, created_at)
      VALUES (?, ?, ?, ?, ?)
      RETURNING id, name, description, created_at`,
			args: [
				id,
				data.name,
				encryptedValue,
				data.description || null,
				Date.now(),
			],
		});
		return result.rows[0] as unknown as SecretRow;
	},

	async list(): Promise<SecretRow[]> {
		const result = await db.execute(
			"SELECT id, name, description, created_at FROM secrets ORDER BY created_at DESC",
		);
		return result.rows as unknown as SecretRow[];
	},

	async getById(id: string): Promise<SecretRow | null> {
		const result = await db.execute({
			sql: "SELECT id, name, description, created_at FROM secrets WHERE id = ?",
			args: [id],
		});
		return (result.rows[0] as unknown as SecretRow) ?? null;
	},

	/** Check if any models reference this secret. Returns model names if in use. */
	async getLinkedModels(id: string): Promise<string[]> {
		const result = await db.execute({
			sql: "SELECT name FROM models WHERE secret_id = ?",
			args: [id],
		});
		return (result.rows as unknown as { name: string }[]).map((r) => r.name);
	},

	async deleteById(id: string): Promise<boolean> {
		const result = await db.execute({
			sql: "DELETE FROM secrets WHERE id = ?",
			args: [id],
		});
		return result.rowsAffected > 0;
	},

	/** Decrypt and return the raw secret value — use carefully */
	async getDecryptedValue(id: string): Promise<string | null> {
		const config = getConfig();
		const result = await db.execute({
			sql: "SELECT value FROM secrets WHERE id = ?",
			args: [id],
		});
		const row = result.rows[0] as unknown as { value: ArrayBuffer } | undefined;
		if (!row) return null;
		return decrypt(Buffer.from(row.value), config.encryptionKey);
	},
};
