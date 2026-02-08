/**
 * API Key service — PocketBase-style admin/client key management.
 *
 * Admin keys: full access to all endpoints (CRUD agents, models, secrets, keys).
 * Client keys: scoped to specific agent IDs (run agents only).
 *
 * Keys are stored as SHA-256 hashes. The raw key is shown once at creation.
 *
 * @module api/keys
 */

import { db } from "../db";
import type {
	ApiKeyCreated,
	ApiKeyPublic,
	ApiKeyRow,
	ApiKeyScope,
	CreateApiKeyInput,
} from "../shared/types";

const KEY_PREFIX_LENGTH = 8;

/** Generate a cryptographically random API key: pa_{scope}_{random} */
function generateRawKey(scope: ApiKeyScope): string {
	const random = crypto.randomUUID().replace(/-/g, "");
	return `pa_${scope}_${random}`;
}

/** SHA-256 hash of a raw key for storage */
async function hashKey(rawKey: string): Promise<string> {
	const encoded = new TextEncoder().encode(rawKey);
	const hash = await crypto.subtle.digest("SHA-256", encoded);
	return Array.from(new Uint8Array(hash))
		.map((b) => b.toString(16).padStart(2, "0"))
		.join("");
}

function rowToPublic(row: ApiKeyRow): ApiKeyPublic {
	return {
		id: row.id,
		name: row.name,
		key_prefix: row.key_prefix,
		scope: row.scope,
		agent_ids: row.agent_ids_json ? JSON.parse(row.agent_ids_json) : null,
		created_at: row.created_at,
		last_used_at: row.last_used_at,
	};
}

export const KeyService = {
	/** Create a new API key. Returns the raw key exactly once. */
	async create(input: CreateApiKeyInput): Promise<ApiKeyCreated> {
		const id = crypto.randomUUID();
		const rawKey = generateRawKey(input.scope);
		const keyHash = await hashKey(rawKey);
		const keyPrefix = rawKey.slice(0, KEY_PREFIX_LENGTH);
		const now = Date.now();

		const agentIdsJson =
			input.scope === "client" && input.agent_ids?.length
				? JSON.stringify(input.agent_ids)
				: null;

		db.run(
			`INSERT INTO api_keys (id, name, key_hash, key_prefix, scope, agent_ids_json, created_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?)`,
			[id, input.name, keyHash, keyPrefix, input.scope, agentIdsJson, now],
		);

		return {
			id,
			name: input.name,
			key_prefix: keyPrefix,
			scope: input.scope,
			agent_ids: agentIdsJson ? JSON.parse(agentIdsJson) : null,
			created_at: now,
			last_used_at: null,
			raw_key: rawKey,
		};
	},

	/** List all non-revoked API keys (never includes hashes). */
	list(): ApiKeyPublic[] {
		const rows = db
			.query("SELECT * FROM api_keys WHERE revoked_at IS NULL ORDER BY created_at DESC")
			.all() as ApiKeyRow[];
		return rows.map(rowToPublic);
	},

	/** Get a single key by ID (public fields only). */
	getById(id: string): ApiKeyPublic | null {
		const row = db
			.query("SELECT * FROM api_keys WHERE id = ? AND revoked_at IS NULL")
			.get(id) as ApiKeyRow | null;
		return row ? rowToPublic(row) : null;
	},

	/** Revoke a key (soft delete — sets revoked_at). */
	revoke(id: string): boolean {
		const result = db.run(
			"UPDATE api_keys SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL",
			[Date.now(), id],
		);
		return result.changes > 0;
	},

	/**
	 * Validate a raw key against stored hashes.
	 * Returns the full row if valid, null otherwise.
	 * Also updates last_used_at on successful validation.
	 */
	async validate(rawKey: string): Promise<ApiKeyRow | null> {
		const keyHash = await hashKey(rawKey);
		const row = db
			.query("SELECT * FROM api_keys WHERE key_hash = ? AND revoked_at IS NULL")
			.get(keyHash) as ApiKeyRow | null;

		if (row) {
			db.run("UPDATE api_keys SET last_used_at = ? WHERE id = ?", [
				Date.now(),
				row.id,
			]);
		}

		return row;
	},
};
