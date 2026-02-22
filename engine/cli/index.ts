import { mkdir, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { logger } from "../utils/logger";

export interface CLIConfig {
	port: number;
	dataDir: string;
	encryptionKey: string;
	adminKey?: string;
	logLevel?: "debug" | "info" | "warn" | "error";
}

export type CLICommand = "serve" | "keys-show";

export type ParseResult = {
	command: CLICommand;
	config: CLIConfig;
	values: Record<string, unknown>;
	positionals: string[];
};

export async function parseCli(): Promise<ParseResult> {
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

	const command = resolveCommand(positionals);
	const dataDir = resolveDataDir(values);

	if (command === "keys-show") {
		return {
			command,
			config: {
				port: 4631,
				dataDir,
				encryptionKey: "",
				logLevel: "info",
			},
			values,
			positionals,
		};
	}

	await ensureDataDir(dataDir);
	await ensureWritableDataDir(dataDir);

	const portRaw = (values.port as string) || String(process.env.PORT || "4631");
	const port = Number(portRaw);
	if (!Number.isInteger(port) || port < 1 || port > 65535) {
		logger.error(
			`Invalid port: ${portRaw}. Must be an integer between 1 and 65535.`,
		);
		process.exit(1);
	}

	const encryptionKey = await getEncryptionKey(values, dataDir);
	const adminKey =
		(values["admin-key"] as string) || (values.adminKey as string) || undefined;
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

function resolveCommand(positionals: string[]): CLICommand {
	const first = positionals[0];
	if (!first || first === "serve") {
		return "serve";
	}
	if (first === "keys") {
		if (positionals[1] === "show") {
			return "keys-show";
		}
		logger.error("Unknown keys subcommand:", String(positionals[1] ?? ""));
		printHelpAndExit(1);
	}

	logger.error("Unknown command:", first);
	printHelpAndExit(1);
}

function resolveDataDir(values: Record<string, unknown>): string {
	const rawDataDir =
		(values["data-dir"] as string) || (values.dataDir as string) || "./pa_data";
	return resolve(process.cwd(), rawDataDir);
}

async function ensureDataDir(dataDir: string): Promise<void> {
	let dataDirExists = false;
	try {
		const s = await stat(dataDir);
		dataDirExists = s.isDirectory();
	} catch (_e) {
		// Does not exist
	}

	if (!dataDirExists) {
		try {
			await mkdir(dataDir, { recursive: true });
			logger.warn(`Data directory did not exist. Created: ${dataDir}`);
		} catch (e) {
			logger.error(`Failed to create data directory: ${dataDir}`);
			logger.error(e instanceof Error ? e.message : String(e));
			process.exit(1);
		}
	}
}

async function ensureWritableDataDir(dataDir: string): Promise<void> {
	try {
		const testPath = join(dataDir, ".write_test");
		await Bun.write(testPath, "ok");
		await Bun.file(testPath).delete();
	} catch (e) {
		logger.error(`Data directory not writable: ${dataDir}`);
		logger.error(e instanceof Error ? e.message : String(e));
		process.exit(1);
	}
}

async function getEncryptionKey(
	values: Record<string, unknown>,
	dataDir: string,
): Promise<string> {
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

function printHelpAndExit(code = 0): never {
	console.log(`Pocket Agent Runtime

Usage:
  pocket-agents serve [options]
  pocket-agents keys show [options]

Options:
  --port <number>         Port to listen on (default: 4631)
  --data-dir <path>       Data directory (default: ./pa_data)
  --encryption-key <key>  Provide an encryption key (auto-generated if omitted)
  --admin-key <key>       Add an admin API key at startup (serve only)
  --log-level <level>     Set logging level: debug, info, warn, error (default: info)
  --help                  Show this help message
`);
	process.exit(code);
}

export default parseCli;
