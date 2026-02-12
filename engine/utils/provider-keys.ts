/**
 * Provider key placeholder resolution — shared by runtime tool execution
 * and the ToolService test endpoint.
 *
 * Replaces ${provider_keys.key_name} placeholders in header values with
 * the decrypted key values from the database.
 *
 * @module utils/provider-keys
 */

import { ProviderKeyService } from "../api/provider-keys";
import { db } from "../db";

/** Replace ${provider_keys.key_name} placeholders with decrypted values. */
export async function resolveProviderKeyPlaceholders(
	text: string,
): Promise<string> {
	const pattern = /\$\{provider_keys\.([^}]+)\}/g;
	const matches = [...text.matchAll(pattern)];
	if (matches.length === 0) return text;

	// Batch: collect unique names, resolve once each
	const uniqueNames = new Set(matches.map((m) => m[1]));
	const resolved = new Map<string, string>();

	for (const keyName of uniqueNames) {
		const keys = await db.execute({
			sql: "SELECT id FROM provider_keys WHERE name = ?",
			args: [keyName as string],
		});
		const row = keys.rows[0] as unknown as { id: string } | undefined;
		if (!row) {
			throw new Error(`Provider key not found: "${keyName}"`);
		}
		const decrypted = await ProviderKeyService.getDecryptedValue(row.id);
		if (decrypted !== null) {
			resolved.set(keyName as string, decrypted);
		} else {
			throw new Error(`Failed to decrypt provider key: "${keyName}"`);
		}
	}

	let result = text;
	for (const match of matches) {
		const keyName = match[1];
		if (!keyName) continue;
		const keyValue = resolved.get(keyName);
		if (keyValue !== undefined) {
			result = result.replaceAll(match[0], keyValue);
		}
	}
	return result;
}
