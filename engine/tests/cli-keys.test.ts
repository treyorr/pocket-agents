import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { createClient } from "@libsql/client";
import { showActiveAdminKeys } from "../cli/keys";

describe("keys show CLI", () => {
	let tempDir = "";
	const originalLog = console.log;

	beforeEach(async () => {
		tempDir = await mkdtemp(join(process.cwd(), "tmp-cli-keys-"));
	});

	afterEach(async () => {
		console.log = originalLog;
		await rm(tempDir, { recursive: true, force: true });
	});

	it("prints key prefixes and names for active admin keys", async () => {
		const dbPath = join(tempDir, "runtime.db");
		const db = createClient({ url: `file:${dbPath}` });
		await db.execute(`CREATE TABLE IF NOT EXISTS api_keys (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      key_hash TEXT NOT NULL UNIQUE,
      key_prefix TEXT NOT NULL,
      scope TEXT NOT NULL,
      agent_ids_json TEXT,
      created_at INTEGER NOT NULL,
      last_used_at INTEGER,
      revoked_at INTEGER
    )`);
		await db.execute({
			sql: `INSERT INTO api_keys (id, name, key_hash, key_prefix, scope, agent_ids_json, created_at, revoked_at)
        VALUES (?, ?, ?, ?, ?, NULL, ?, NULL)`,
			args: [
				"k1",
				"Initial admin key",
				"h1",
				"pk_admin_abc123",
				"admin",
				Date.now(),
			],
		});
		await db.close();

		const logSpy = mock(() => {});
		console.log = logSpy;

		const code = await showActiveAdminKeys(tempDir);
		expect(code).toBe(0);
		expect(logSpy).toHaveBeenCalledWith("Active admin keys:");
		expect(
			(logSpy.mock.calls as string[][]).some((call) =>
				String(call[0]).includes(
					`pk_admin_abc123...  (name: "Initial admin key")`,
				),
			),
		).toBe(true);
	});

	it("returns a helpful error when runtime DB is missing", async () => {
		const logSpy = mock(() => {});
		console.log = logSpy;

		const code = await showActiveAdminKeys(tempDir);
		expect(code).toBe(1);
		expect(
			(logSpy.mock.calls as string[][]).some((call) =>
				String(call[0]).includes("No runtime database found"),
			),
		).toBe(true);
	});
});
