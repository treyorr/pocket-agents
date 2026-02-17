import { getConfig } from "./config";
import type { InfoResponse } from "./shared/types";

const DEFAULT_VERSION = "0.1.0";

async function resolveVersion(): Promise<string> {
	try {
		const packageJsonText = await Bun.file(
			new URL("../package.json", import.meta.url),
		).text();
		const parsed = JSON.parse(packageJsonText) as { version?: string };
		if (parsed.version && typeof parsed.version === "string") {
			return parsed.version;
		}
	} catch {
		// Fallback to a safe default when package metadata is unavailable.
	}

	return DEFAULT_VERSION;
}

const VERSION = await resolveVersion();

export function getAppInfo(): InfoResponse {
	const config = getConfig();
	const port =
		config && typeof config.port === "number" && config.port > 0
			? config.port
			: 4631;

	return {
		service: "pocket-agents",
		version: VERSION,
		status: "running",
		runtime: `Bun ${Bun.version}`,
		database: "@libsql/client",
		port,
	};
}
