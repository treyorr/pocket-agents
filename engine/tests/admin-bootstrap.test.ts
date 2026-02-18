import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { db, initDb } from "../db";
import { bootstrapAdminKeys } from "../runtime/admin-keys";

async function countActiveAdminKeys(): Promise<number> {
	const result = await db.execute(
		"SELECT COUNT(*) as count FROM api_keys WHERE scope = 'admin' AND revoked_at IS NULL",
	);
	return Number(result.rows[0]?.count ?? 0);
}

describe("admin key bootstrap", () => {
	let tempDir = "";
	const originalLog = console.log;

	beforeEach(async () => {
		tempDir = await mkdtemp(join(process.cwd(), "tmp-admin-bootstrap-"));
		await initDb(tempDir);
	});

	afterEach(async () => {
		console.log = originalLog;
		try {
			db.close();
		} catch (_) {
			// ignore close errors in tests
		}
		await rm(tempDir, { recursive: true, force: true });
	});

	it("generates and stores an admin key when DB has none and CLI key is absent", async () => {
		const logSpy = mock(() => {});
		console.log = logSpy;

		await bootstrapAdminKeys(undefined);

		expect(await countActiveAdminKeys()).toBe(1);
		expect(logSpy).toHaveBeenCalledWith(
			"━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━",
		);
		expect(
			logSpy.mock.calls.some((call) =>
				String(call[0]).startsWith("  pk_admin_"),
			),
		).toBe(true);
	});

	it("stores CLI-provided admin key when DB has none and prints nothing", async () => {
		const logSpy = mock(() => {});
		console.log = logSpy;

		await bootstrapAdminKeys("pk_admin_aabbccddeeff00112233445566778899");

		expect(await countActiveAdminKeys()).toBe(1);
		expect(logSpy).not.toHaveBeenCalled();
	});

	it("adds a new CLI key on restart when admin keys already exist", async () => {
		await bootstrapAdminKeys("pk_admin_11111111111111111111111111111111");
		await bootstrapAdminKeys("pk_admin_22222222222222222222222222222222");
		expect(await countActiveAdminKeys()).toBe(2);
	});

	it("does not duplicate a CLI key that already exists", async () => {
		await bootstrapAdminKeys("pk_admin_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
		await bootstrapAdminKeys("pk_admin_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
		expect(await countActiveAdminKeys()).toBe(1);
	});
});
