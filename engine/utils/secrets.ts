/**
 * Secret placeholder resolution — shared by runtime tool execution
 * and the ToolService test endpoint.
 *
 * Replaces ${secrets.secret_name} placeholders in header values with
 * the decrypted secret values from the database.
 *
 * @module utils/secrets
 */

import { SecretService } from "../api/secrets";
import { db } from "../db";

/** Replace ${secrets.secret_name} placeholders with decrypted values. */
export async function resolveSecretPlaceholders(
	value: string,
): Promise<string> {
	const pattern = /\$\{secrets\.([^}]+)\}/g;
	const matches = [...value.matchAll(pattern)];
	if (matches.length === 0) return value;

	// Batch: collect unique secret names, resolve once each
	const uniqueNames = [...new Set(matches.map((m) => m[1] as string))];
	const resolved = new Map<string, string>();

	for (const secretName of uniqueNames) {
		const secrets = await db.execute({
			sql: "SELECT id FROM secrets WHERE name = ?",
			args: [secretName],
		});
		const row = secrets.rows[0] as unknown as { id: string } | undefined;
		if (!row) {
			throw new Error(`Secret not found: "${secretName}"`);
		}
		const decrypted = await SecretService.getDecryptedValue(row.id);
		if (decrypted === null) {
			throw new Error(`Failed to decrypt secret: "${secretName}"`);
		}
		resolved.set(secretName, decrypted);
	}

	let result = value;
	for (const match of matches) {
		const secretName = match[1] as string;
		const secretValue = resolved.get(secretName);
		if (secretValue !== undefined) {
			result = result.replaceAll(match[0], secretValue);
		}
	}
	return result;
}
