/**
 * Database layer — @libsql/client in local file mode (SQLite-compatible).
 *
 * Migrations can be added in this file for future updates.
 *
 * @module db
 */

import { join } from "node:path";
import { type Client, createClient } from "@libsql/client";

export let db: Client;

/**
 * Initialise the database. Creates the file if it doesn't exist,
 * creates all tables, and returns the client.
 */
export async function initDb(dataDir: string): Promise<Client> {
	const dbPath = join(dataDir, "runtime.db");
	db = createClient({ url: `file:${dbPath}` });

	await db.execute("PRAGMA journal_mode = WAL");
	await db.execute("PRAGMA foreign_keys = ON");

	await db.batch(
		[
			// ── Provider Keys (must come before models) ───────────
			`CREATE TABLE IF NOT EXISTS provider_keys (
        id TEXT PRIMARY KEY,
        name TEXT UNIQUE NOT NULL,
        value BLOB NOT NULL,
        description TEXT,
        created_at INTEGER NOT NULL
      )`,

			// ── Models ─────────────────────────────────────────────
			`CREATE TABLE IF NOT EXISTS models (
        id TEXT PRIMARY KEY,
        name TEXT UNIQUE NOT NULL,
        provider TEXT NOT NULL,
        type TEXT NOT NULL,
        provider_key_id TEXT REFERENCES provider_keys(id),
        config_json TEXT,
        created_at INTEGER NOT NULL
      )`,

			// ── Agents ─────────────────────────────────────────────
			`CREATE TABLE IF NOT EXISTS agents (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT,
        chat_model_id TEXT NOT NULL REFERENCES models(id),
        knowledge_collection_id TEXT,
        config_json TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )`,

			// ── Collections (RAG knowledge bases) ──────────────────
			`CREATE TABLE IF NOT EXISTS collections (
        id TEXT PRIMARY KEY,
        name TEXT UNIQUE NOT NULL,
        description TEXT,
        embedding_model_id TEXT NOT NULL REFERENCES models(id),
        embedding_dimensions INTEGER NOT NULL DEFAULT 1536,
        item_count INTEGER DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )`,

			// ── Memory items (chunks in a collection) ──────────────
			`CREATE TABLE IF NOT EXISTS memory_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        collection_id TEXT NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
        content TEXT NOT NULL,
        metadata_json TEXT,
        file_id TEXT,
        created_at INTEGER NOT NULL
      )`,

			// ── Memory vectors (rowid matches memory_items.id) ─────
			`CREATE TABLE IF NOT EXISTS memory_vectors (
        rowid INTEGER PRIMARY KEY,
        embedding BLOB NOT NULL
      )`,

			// ── Files (uploaded documents) ─────────────────────────
			`CREATE TABLE IF NOT EXISTS files (
        id TEXT PRIMARY KEY,
        filename TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        collection_id TEXT NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
        storage_path TEXT NOT NULL,
        metadata_json TEXT,
        ingestion_status TEXT DEFAULT 'pending' CHECK (ingestion_status IN ('pending', 'processing', 'completed', 'failed')),
        chunk_count INTEGER DEFAULT 0,
        error_message TEXT,
        created_at INTEGER NOT NULL
      )`,

			// ── Tools ──────────────────────────────────────────────
			`CREATE TABLE IF NOT EXISTS tools (
        id TEXT PRIMARY KEY,
        name TEXT UNIQUE NOT NULL,
        description TEXT NOT NULL,
        parameters_json TEXT NOT NULL,
        type TEXT NOT NULL CHECK (type IN ('http', 'internal')),
        config_json TEXT NOT NULL,
        requires_approval INTEGER DEFAULT 0,
        created_at INTEGER NOT NULL
      )`,

			// ── Agent ↔ Tool join table ────────────────────────────
			`CREATE TABLE IF NOT EXISTS agent_tools (
        agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
        tool_id TEXT NOT NULL REFERENCES tools(id) ON DELETE CASCADE,
        PRIMARY KEY (agent_id, tool_id)
      )`,

			// ── Runs (durable agent execution) ─────────────────────
			`CREATE TABLE IF NOT EXISTS runs (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL REFERENCES agents(id),
        input_json TEXT NOT NULL,
        output_json TEXT,
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'waiting', 'awaiting_approval', 'completed', 'failed')),
        pending_tool_call_json TEXT,
        tokens_prompt INTEGER DEFAULT 0,
        tokens_completion INTEGER DEFAULT 0,
        tokens_total INTEGER DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )`,

			// ── Events (run event log) ─────────────────────────────
			`CREATE TABLE IF NOT EXISTS events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
        type TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        created_at INTEGER NOT NULL
      )`,

			// ── Run callbacks ──────────────────────────────────────
			`CREATE TABLE IF NOT EXISTS run_callbacks (
        id TEXT PRIMARY KEY,
        run_id TEXT NOT NULL REFERENCES runs(id),
        callback_url TEXT NOT NULL,
        include_full_timeline INTEGER DEFAULT 0,
        retry_count INTEGER DEFAULT 0,
        retry_max INTEGER DEFAULT 3,
        status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'succeeded', 'failed')),
        error_message TEXT,
        created_at INTEGER NOT NULL,
        completed_at INTEGER
      )`,

			// ── API keys (admin + client) ──────────────────────────
			`CREATE TABLE IF NOT EXISTS api_keys (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        key_hash TEXT NOT NULL UNIQUE,
        key_prefix TEXT NOT NULL,
        scope TEXT NOT NULL CHECK (scope IN ('admin', 'client')),
        agent_ids_json TEXT,
        created_at INTEGER NOT NULL,
        last_used_at INTEGER,
        revoked_at INTEGER
      )`,

			// ── Conversations (multi-turn chat persistence) ────────
			`CREATE TABLE IF NOT EXISTS conversations (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
        title TEXT,
        messages_json TEXT NOT NULL DEFAULT '[]',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )`,

			// ── Indexes ────────────────────────────────────────────
			`CREATE INDEX IF NOT EXISTS idx_events_run_id ON events(run_id, id ASC)`,
			`CREATE INDEX IF NOT EXISTS idx_conversations_agent ON conversations(agent_id, updated_at DESC)`,

			// ── Admin Users (Superuser) ────────────────────────────
			`CREATE TABLE IF NOT EXISTS admin_users (
				id TEXT PRIMARY KEY,
				email TEXT UNIQUE NOT NULL,
				password_hash TEXT NOT NULL,
				created_at INTEGER NOT NULL,
				updated_at INTEGER NOT NULL
			)`,
		],
		"write",
	);

	// ── Migrations: add columns that may be missing on older databases ──
	const migrations: string[] = [
		"ALTER TABLE runs ADD COLUMN tokens_prompt INTEGER DEFAULT 0",
		"ALTER TABLE runs ADD COLUMN tokens_completion INTEGER DEFAULT 0",
		"ALTER TABLE runs ADD COLUMN tokens_total INTEGER DEFAULT 0",
		"ALTER TABLE collections ADD COLUMN updated_at INTEGER",
	];

	for (const sql of migrations) {
		try {
			await db.execute(sql);
		} catch (_) {
			// Column already exists — safe to ignore
		}
	}

	try {
		await db.execute(
			"UPDATE collections SET updated_at = created_at WHERE updated_at IS NULL",
		);
	} catch (_) {
		// Safe on fresh databases where table may be empty or migration just applied.
	}

	return db;
}
