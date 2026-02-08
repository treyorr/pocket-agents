import { Database } from "bun:sqlite";
import { platform } from "node:process";
import { join } from "node:path";
import { getLoadablePath } from "sqlite-vec";

export let db: Database;

/**
 * Resolve a system SQLite library that supports dynamic extensions.
 * Bun's built-in SQLite disables loadExtension, so we need the Homebrew
 * or system-installed version for sqlite-vec support.
 */
function findCustomSQLitePath(): string | null {
	const candidates =
		platform === "darwin"
			? [
					"/opt/homebrew/opt/sqlite/lib/libsqlite3.dylib",
					"/usr/local/opt/sqlite3/lib/libsqlite3.dylib",
					"/usr/local/opt/sqlite/lib/libsqlite3.dylib",
				]
			: platform === "linux"
				? [
						"/usr/lib/x86_64-linux-gnu/libsqlite3.so.0",
						"/usr/lib/aarch64-linux-gnu/libsqlite3.so.0",
						"/usr/lib/libsqlite3.so",
					]
				: [];

	for (const p of candidates) {
		try {
			if (Bun.file(p).size > 0) return p;
		} catch {
			// not found, try next
		}
	}
	return null;
}

export function initDb(dataDir: string) {
	// Use a system SQLite that supports dynamic extensions (for sqlite-vec)
	const customSqlite = findCustomSQLitePath();
	if (customSqlite) {
		Database.setCustomSQLite(customSqlite);
	}

	const dbPath = join(dataDir, "runtime.db");
	db = new Database(dbPath, { create: true });

	// Load sqlite-vec extension
	try {
		db.loadExtension(getLoadablePath());
	} catch (e) {
		console.warn(
			"[WARN] sqlite-vec extension could not be loaded. Vector search disabled.",
			e instanceof Error ? e.message : e,
		);
	}

	// Enable WAL mode for better concurrency
	db.exec("PRAGMA journal_mode = WAL;");

	// Initialize tables
	db.exec(`
		CREATE TABLE IF NOT EXISTS models (
			id TEXT PRIMARY KEY,
			name TEXT UNIQUE NOT NULL,
			provider TEXT NOT NULL,
			type TEXT NOT NULL,
			secret_id TEXT REFERENCES secrets(id),
			config_json TEXT,
			created_at INTEGER NOT NULL
		);

		CREATE TABLE IF NOT EXISTS secrets (
			id TEXT PRIMARY KEY,
			name TEXT UNIQUE NOT NULL,
			value BLOB NOT NULL,
			description TEXT,
			created_at INTEGER NOT NULL
		);

		CREATE TABLE IF NOT EXISTS agents (
			id TEXT PRIMARY KEY,
			name TEXT NOT NULL,
			description TEXT,
			chat_model_id TEXT NOT NULL REFERENCES models(id),
			knowledge_collection_id TEXT,
			config_json TEXT,
			created_at INTEGER NOT NULL,
			updated_at INTEGER NOT NULL
		);

		CREATE TABLE IF NOT EXISTS events (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			run_id TEXT,
			type TEXT NOT NULL,
			level TEXT DEFAULT 'info',
			payload_json TEXT NOT NULL,
			created_at INTEGER NOT NULL
		);

		CREATE TABLE IF NOT EXISTS api_keys (
			id TEXT PRIMARY KEY,
			name TEXT NOT NULL,
			key_hash TEXT NOT NULL UNIQUE,
			key_prefix TEXT NOT NULL,
			scope TEXT NOT NULL CHECK (scope IN ('admin', 'client')),
			agent_ids_json TEXT,
			created_at INTEGER NOT NULL,
			last_used_at INTEGER,
			revoked_at INTEGER
		);

		CREATE TABLE IF NOT EXISTS collections (
			id TEXT PRIMARY KEY,
			name TEXT UNIQUE NOT NULL,
			description TEXT,
			embedding_model_id TEXT NOT NULL REFERENCES models(id),
			embedding_dimensions INTEGER NOT NULL DEFAULT 1536,
			item_count INTEGER DEFAULT 0,
			created_at INTEGER NOT NULL
		);

		CREATE TABLE IF NOT EXISTS memory_items (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			collection_id TEXT NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
			content TEXT NOT NULL,
			metadata_json TEXT,
			file_id TEXT,
			created_at INTEGER NOT NULL
		);

		CREATE TABLE IF NOT EXISTS files (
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
		);
	`);

	// sqlite-vec virtual table — must be created separately (can't be in multi-statement exec)
	// Dimension is dynamic per collection, but vec0 needs a fixed dimension at table creation.
	// We use a lookup table pattern: memory_vectors stores rowid → memory_items.id
	try {
		db.exec(
			"CREATE VIRTUAL TABLE IF NOT EXISTS memory_vectors USING vec0(embedding float[1536])",
		);
	} catch {
		// sqlite-vec not loaded — vector search will be unavailable
	}

	// Safe migrations — add columns to existing tables (ALTER TABLE throws if column exists)
	const migrate = (sql: string) => {
		try {
			db.exec(sql);
		} catch {
			// Column already exists — ignore
		}
	};
	migrate(
		"ALTER TABLE models ADD COLUMN secret_id TEXT REFERENCES secrets(id)",
	);

	return db;
}
