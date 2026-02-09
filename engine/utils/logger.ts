import { appendFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { getConfig } from "../config";

export enum LogLevel {
	INFO = "info",
	WARN = "warn",
	ERROR = "error",
	DEBUG = "debug",
}

export async function log(level: LogLevel, message: string, data?: unknown) {
	const config = getConfig();
	const timestamp = new Date().toISOString();

	const logEntry = {
		timestamp,
		level,
		message,
		data,
	};

	// Log to console immediately (direct console calls to avoid recursion)
	const consoleMsg = data ? `${message} ${JSON.stringify(data)}` : message;
	switch (level) {
		case LogLevel.INFO:
			console.log(`[INFO] ${consoleMsg}`);
			break;
		case LogLevel.WARN:
			console.warn(`[WARN] ${consoleMsg}`);
			break;
		case LogLevel.ERROR:
			console.error(`[ERROR] ${consoleMsg}`);
			break;
		case LogLevel.DEBUG:
			console.debug(`[DEBUG] ${consoleMsg}`);
			break;
	}

	// Log to app.jsonl only if config is initialized
	if (config?.dataDir) {
		const logString = JSON.stringify(logEntry);
		const logDir = join(config.dataDir, "logs");
		const logPath = join(logDir, "app.jsonl");

		try {
			await mkdir(logDir, { recursive: true });
			await appendFile(logPath, `${logString}\n`);
		} catch (_e) {
			// Fail silently for file logging if it error to avoid recursion
		}
	}
}

export const logger = {
	info: (msg: string, data?: unknown) => log(LogLevel.INFO, msg, data),
	warn: (msg: string, data?: unknown) => log(LogLevel.WARN, msg, data),
	error: (msg: string, data?: unknown) => log(LogLevel.ERROR, msg, data),
	debug: (msg: string, data?: unknown) => log(LogLevel.DEBUG, msg, data),
};
