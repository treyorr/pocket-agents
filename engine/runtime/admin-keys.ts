import { KeyService } from "../api/keys";

function generateAdminRawKey(): string {
	const random = crypto.randomUUID().replace(/-/g, "");
	return `pk_admin_${random}`;
}

function printGeneratedAdminKey(rawKey: string): void {
	console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
	console.log("  Admin key (shown once):");
	console.log(`  ${rawKey}`);
	console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
}

/**
 * Ensure admin keys exist at startup and apply optional CLI-provided admin key.
 */
export async function bootstrapAdminKeys(
	cliAdminKey: string | undefined,
): Promise<void> {
	const activeAdminKeyCount = await KeyService.countActiveAdminKeys();

	if (activeAdminKeyCount > 0) {
		if (cliAdminKey) {
			await KeyService.upsertAdminKey(cliAdminKey, "CLI admin key");
		}
		return;
	}

	if (cliAdminKey) {
		await KeyService.upsertAdminKey(cliAdminKey, "Initial admin key");
		return;
	}

	const generated = generateAdminRawKey();
	await KeyService.upsertAdminKey(generated, "Initial admin key");
	printGeneratedAdminKey(generated);
}
