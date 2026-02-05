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

		CREATE TABLE IF NOT EXISTS events (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			run_id TEXT,
			type TEXT NOT NULL,
			level TEXT DEFAULT 'info',
			payload_json TEXT NOT NULL,
			created_at INTEGER NOT NULL
		);
	`);

	return db;
}
