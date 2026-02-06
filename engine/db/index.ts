import { Database } from "bun:sqlite";
import { join } from "node:path";

export let db: Database;

export function initDb(dataDir: string) {
	const dbPath = join(dataDir, "runtime.db");
	db = new Database(dbPath, { create: true });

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
	`);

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
