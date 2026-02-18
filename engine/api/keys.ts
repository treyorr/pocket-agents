/**
 * API Key service — PocketBase-style admin/client key management.
 *
 * Admin keys: full access to all endpoints (CRUD agents, models, provider keys, keys).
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

const KEY_PREFIX_LENGTH = 15;
const ADMIN_KEY_PREFIX = "pk_admin_";
const CLIENT_KEY_PREFIX = "pk_client_";

/** Generate a cryptographically random API key with a scope prefix. */
function generateRawKey(scope: ApiKeyScope): string {
	const random = crypto.randomUUID().replace(/-/g, "");
	return scope === "admin"
		? `${ADMIN_KEY_PREFIX}${random}`
		: `${CLIENT_KEY_PREFIX}${random}`;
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
	async hashKey(rawKey: string): Promise<string> {
		return hashKey(rawKey);
	},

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

		await db.execute({
			sql: `INSERT INTO api_keys (id, name, key_hash, key_prefix, scope, agent_ids_json, created_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?)`,
			args: [
				id,
				input.name,
				keyHash,
				keyPrefix,
				input.scope,
				agentIdsJson,
				now,
			],
		});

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
	async list(): Promise<ApiKeyPublic[]> {
		const result = await db.execute(
			"SELECT * FROM api_keys WHERE revoked_at IS NULL ORDER BY created_at DESC",
		);
		const rows = result.rows as unknown as ApiKeyRow[];
		return rows.map(rowToPublic);
	},

	/** Get a single key by ID (public fields only). */
	async getById(id: string): Promise<ApiKeyPublic | null> {
		const result = await db.execute({
			sql: "SELECT * FROM api_keys WHERE id = ? AND revoked_at IS NULL",
			args: [id],
		});
		const row = result.rows[0] as unknown as ApiKeyRow | undefined;
		return row ? rowToPublic(row) : null;
	},

	/** Revoke a key (soft delete — sets revoked_at). */
	async revoke(id: string): Promise<boolean> {
		const result = await db.execute({
			sql: "UPDATE api_keys SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL",
			args: [Date.now(), id],
		});
		return result.rowsAffected > 0;
	},

	/** Count active admin-scoped keys. */
	async countActiveAdminKeys(): Promise<number> {
		const result = await db.execute(
			"SELECT COUNT(*) as count FROM api_keys WHERE scope = 'admin' AND revoked_at IS NULL",
		);
		return Number(result.rows[0]?.count ?? 0);
	},

	/** Insert an admin key from a provided raw value. No-op if already present. */
	async upsertAdminKey(rawKey: string, name: string): Promise<boolean> {
		const id = crypto.randomUUID();
		const keyHash = await hashKey(rawKey);
		const keyPrefix = rawKey.slice(0, KEY_PREFIX_LENGTH);
		const now = Date.now();

		const result = await db.execute({
			sql: `INSERT OR IGNORE INTO api_keys (id, name, key_hash, key_prefix, scope, agent_ids_json, created_at)
			 VALUES (?, ?, ?, ?, 'admin', NULL, ?)`,
			args: [id, name, keyHash, keyPrefix, now],
		});

		return result.rowsAffected > 0;
	},

	/** Find a single active key row without exposing hashes to callers. */
	async getActiveById(id: string): Promise<ApiKeyRow | null> {
		const result = await db.execute({
			sql: "SELECT * FROM api_keys WHERE id = ? AND revoked_at IS NULL",
			args: [id],
		});
		const row = result.rows[0] as unknown as ApiKeyRow | undefined;
		return row ?? null;
	},

	async listActiveAdminKeys(): Promise<
		Pick<ApiKeyRow, "key_prefix" | "name">[]
	> {
		const result = await db.execute(
			"SELECT key_prefix, name FROM api_keys WHERE scope = 'admin' AND revoked_at IS NULL ORDER BY created_at ASC",
		);
		return result.rows as unknown as Pick<ApiKeyRow, "key_prefix" | "name">[];
	},

	/**
	 * Validate a raw key against stored hashes.
	 * Returns the full row if valid, null otherwise.
	 * Also updates last_used_at on successful validation.
	 */
	async validate(rawKey: string): Promise<ApiKeyRow | null> {
		const keyHash = await hashKey(rawKey);
		const result = await db.execute({
			sql: "SELECT * FROM api_keys WHERE key_hash = ? AND revoked_at IS NULL",
			args: [keyHash],
		});
		const row = result.rows[0] as unknown as ApiKeyRow | undefined;

		if (row) {
			await db.execute({
				sql: "UPDATE api_keys SET last_used_at = ? WHERE id = ?",
				args: [Date.now(), row.id],
			});
		}

		return row ?? null;
	},
};
