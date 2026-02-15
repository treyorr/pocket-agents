import { mkdir, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { logger } from "../utils/logger";

export interface CLIConfig {
	port: number;
	dataDir: string;
	encryptionKey: string;
	/** When set, enables prod-mode auth. Omit for open dev mode. */
	adminKey?: string;
	logLevel?: "debug" | "info" | "warn" | "error";
}

export type ParseResult = {
	command: string;
	config: CLIConfig;
	values: Record<string, unknown>;
	positionals: string[];
};

export async function parseCli(): Promise<ParseResult> {
	// Initialize to avoid use-before-assignment
	let values: Record<string, unknown> = {};
	let positionals: string[] = [];

	try {
		({ values, positionals } = parseArgs({
			args: Bun.argv.slice(2),
			options: {
				port: { type: "string" },
				"data-dir": { type: "string" },
				"encryption-key": { type: "string" },
				"admin-key": { type: "string" },
				"log-level": { type: "string" },
				help: { type: "boolean" },
			},
			strict: true,
			allowPositionals: true,
		}));
	} catch (e: unknown) {
		const msg = e instanceof Error ? e.message : String(e);
		logger.error("Invalid CLI arguments:", msg);
		printHelpAndExit(1);
	}

	if (values.help) {
		printHelpAndExit(0);
	}

	const firstPositional = positionals[0];
	const command =
		typeof firstPositional === "string" && firstPositional
			? firstPositional
			: "serve";
	if (command !== "serve") {
		logger.error("Unknown command:", command);
		printHelpAndExit(1);
	}

	const rawDataDir =
		(values["data-dir"] as string) || (values.dataDir as string) || "./pa_data";
	const dataDir = resolve(process.cwd(), rawDataDir);

	// Ensure data directory exists (create if missing)
	let dataDirExists = false;
	try {
		const s = await stat(dataDir);
		dataDirExists = s.isDirectory();
	} catch (_e) {
		// Does not exist
	}

	if (!dataDirExists) {
		try {
			// Create directory recursively for convenience in dev using node:fs
			await mkdir(dataDir, { recursive: true });
			logger.warn(`Data directory did not exist. Created: ${dataDir}`);
		} catch (e) {
			logger.error(`Failed to create data directory: ${dataDir}`);
			logger.error(e instanceof Error ? e.message : String(e));
			process.exit(1);
		}
	}

	// Validate write permissions by attempting a short write
	try {
		const testPath = join(dataDir, ".write_test");
		await Bun.write(testPath, "ok");
		await Bun.file(testPath).delete();
	} catch (e) {
		logger.error(`Data directory not writable: ${dataDir}`);
		logger.error(e instanceof Error ? e.message : String(e));
		process.exit(1);
	}

	const portRaw = (values.port as string) || String(process.env.PORT || "4631");
	const port = Number(portRaw);
	if (!Number.isInteger(port) || port < 1 || port > 65535) {
		logger.error(
			`Invalid port: ${portRaw}. Must be an integer between 1 and 65535.`,
		);
		process.exit(1);
	}

	async function getEncryptionKey(): Promise<string> {
		const flagKey =
			(values["encryption-key"] as string) || (values.encryptionKey as string);
		if (flagKey) return flagKey;

		const keyFile = Bun.file(join(dataDir, ".encryption_key"));
		if (await keyFile.exists()) {
			return (await keyFile.text()).trim();
		}

		const newKey = crypto.randomUUID().replace(/-/g, "");
		try {
			await Bun.write(keyFile, newKey);
			logger.warn(
				"No encryption key provided. Generated and saved to:",
				keyFile.name,
			);
			return newKey;
		} catch (e) {
			logger.error("Failed to save generated encryption key.");
			throw e;
		}
	}

	const encryptionKey = await getEncryptionKey();

	const adminKey =
		(values["admin-key"] as string) || (values.adminKey as string) || undefined;

	if (adminKey) {
		logger.info("Admin key provided — production auth mode enabled.");
	} else {
		logger.warn("No --admin-key — all routes are unprotected (dev mode).");
	}

	const logLevelRaw = (values["log-level"] as string) || "info";
	const logLevel = ["debug", "info", "warn", "error"].includes(logLevelRaw)
		? (logLevelRaw as "debug" | "info" | "warn" | "error")
		: "info";

	return {
		command,
		config: {
			port,
			dataDir,
			encryptionKey,
			adminKey,
			logLevel,
		},
		values,
		positionals,
	};
}

function printHelpAndExit(code = 0) {
	console.log(`Pocket Agent Runtime

Usage:
  pocket-agents serve [options]

Options:
  --port <number>         Port to listen on (default: 4631)
  --data-dir <path>       Data directory (default: ./pa_data)
  --encryption-key <key>  Provide an encryption key (auto-generated if omitted)
  --admin-key <key>       Enable prod auth (omit for open dev mode)
  --log-level <level>     Set logging level: debug, info, warn, error (default: info)
  --help                  Show this help message
`);
	process.exit(code);
}

export default parseCli;
