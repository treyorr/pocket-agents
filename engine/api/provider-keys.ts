/**
 * Provider Keys service layer — encrypted API key storage.
 * Route handlers in engine/server/routes.ts wire HTTP to these methods.
 *
 * @module api/provider-keys
 */

import { randomUUID } from "node:crypto";
import { getConfig } from "../config";
import { db } from "../db";
import type { CreateProviderKeyInput, ProviderKeyRow } from "../shared/types";
import { decrypt, encrypt } from "../utils/crypto";

// ── Service ─────────────────────────────────────────────────

export const ProviderKeyService = {
	async create(data: CreateProviderKeyInput): Promise<ProviderKeyRow> {
		const config = getConfig();
		const id = `pk_${randomUUID()}`;
		const encryptedValue = encrypt(data.value, config.encryptionKey);

		const result = await db.execute({
			sql: `INSERT INTO provider_keys (id, name, value, description, created_at)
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
		return result.rows[0] as unknown as ProviderKeyRow;
	},

	async list(): Promise<ProviderKeyRow[]> {
		const result = await db.execute(
			"SELECT id, name, description, created_at FROM provider_keys ORDER BY created_at DESC",
		);
		return result.rows as unknown as ProviderKeyRow[];
	},

	async getById(id: string): Promise<ProviderKeyRow | null> {
		const result = await db.execute({
			sql: "SELECT id, name, description, created_at FROM provider_keys WHERE id = ?",
			args: [id],
		});
		return (result.rows[0] as unknown as ProviderKeyRow) ?? null;
	},

	/** Check if any models reference this key. Returns model names if in use. */
	async getLinkedModels(id: string): Promise<string[]> {
		const result = await db.execute({
			sql: "SELECT name FROM models WHERE provider_key_id = ?",
			args: [id],
		});
		return (result.rows as unknown as { name: string }[]).map((r) => r.name);
	},

	async deleteById(id: string): Promise<boolean> {
		const result = await db.execute({
			sql: "DELETE FROM provider_keys WHERE id = ?",
			args: [id],
		});
		return result.rowsAffected > 0;
	},

	/** Decrypt and return the raw key value — use carefully */
	async getDecryptedValue(id: string): Promise<string | null> {
		const config = getConfig();
		const result = await db.execute({
			sql: "SELECT value FROM provider_keys WHERE id = ?",
			args: [id],
		});
		const row = result.rows[0] as unknown as { value: ArrayBuffer } | undefined;
		if (!row) return null;
		return decrypt(Buffer.from(row.value), config.encryptionKey);
	},
};
