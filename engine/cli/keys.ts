import { stat } from "node:fs/promises";
import { join } from "node:path";
import { createClient } from "@libsql/client";

interface AdminKeyListRow {
	key_prefix: string;
	name: string;
}

export async function showActiveAdminKeys(dataDir: string): Promise<number> {
	const dbPath = join(dataDir, "runtime.db");

	try {
		const fileStat = await stat(dbPath);
		if (!fileStat.isFile()) {
			console.log(`No runtime database found at: ${dbPath}`);
			console.log(
				"Start the server with --admin-key to initialize admin access.",
			);
			return 1;
		}
	} catch (_error) {
		console.log(`No runtime database found at: ${dbPath}`);
		console.log(
			"Start the server with --admin-key to initialize admin access.",
		);
		return 1;
	}

	const db = createClient({ url: `file:${dbPath}` });

	try {
		const result = await db.execute(
			"SELECT key_prefix, name FROM api_keys WHERE scope = 'admin' AND revoked_at IS NULL ORDER BY created_at ASC",
		);
		const rows = result.rows as unknown as AdminKeyListRow[];

		if (rows.length === 0) {
			console.log("No active admin keys found.");
			console.log(
				"Use --admin-key on next startup to add an admin key and restore access.",
			);
			return 0;
		}

		console.log("Active admin keys:");
		for (const row of rows) {
			console.log(`  ${row.key_prefix}...  (name: "${row.name}")`);
		}
		console.log("");
		console.log(
			"Note: Full key values cannot be recovered. If access is lost, add a new key",
		);
		console.log(
			"via --admin-key on next startup or create one in the console.",
		);
		return 0;
	} catch (_error) {
		console.log(`Unable to read admin keys from: ${dbPath}`);
		console.log(
			"Ensure the data directory is correct and the database has been initialized.",
		);
		return 1;
	} finally {
		db.close();
	}
}
