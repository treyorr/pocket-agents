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
	create(data: CreateProviderKeyInput): ProviderKeyRow {
		const config = getConfig();
		const id = `pk_${randomUUID()}`;
		const encryptedValue = encrypt(data.value, config.encryptionKey);

		return db
			.query(
				`INSERT INTO provider_keys (id, name, value, description, created_at)
      VALUES (?, ?, ?, ?, ?)
      RETURNING id, name, description, created_at`,
			)
			.get(
				id,
				data.name,
				encryptedValue,
				data.description || null,
				Date.now(),
			) as ProviderKeyRow;
	},

	list(): ProviderKeyRow[] {
		return db
			.query(
				"SELECT id, name, description, created_at FROM provider_keys ORDER BY created_at DESC",
			)
			.all() as ProviderKeyRow[];
	},

	getById(id: string): ProviderKeyRow | null {
		return (
			(db
				.query(
					"SELECT id, name, description, created_at FROM provider_keys WHERE id = ?",
				)
				.get(id) as ProviderKeyRow) ?? null
		);
	},

	/** Check if any models reference this key. Returns model names if in use. */
	getLinkedModels(id: string): string[] {
		const rows = db
			.query("SELECT name FROM models WHERE provider_key_id = ?")
			.all(id) as { name: string }[];
		return rows.map((r) => r.name);
	},

	deleteById(id: string): boolean {
		const result = db
			.query("DELETE FROM provider_keys WHERE id = ?")
			.run(id);
		return result.changes > 0;
	},

	/** Decrypt and return the raw key value — use carefully */
	getDecryptedValue(id: string): string | null {
		const config = getConfig();
		const row = db
			.query("SELECT value FROM provider_keys WHERE id = ?")
			.get(id) as { value: ArrayBuffer } | null;
		if (!row) return null;
		return decrypt(Buffer.from(row.value), config.encryptionKey);
	},
};
