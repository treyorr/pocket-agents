/**
 * PocketAgents entrypoint — CLI → DB → Bun.serve().
 *
 * Follows Bun fullstack docs exactly:
 * - HTML import in `routes` for SPA (bundling + HMR in dev)
 * - Per-method API handlers in `routes`
 * - `fetch()` fallback for SPA client-side routing
 * - `development` mode for HMR + console echo
 *
 * @module index
 */

import homepage from "../ui/index.html";
import { ToolService } from "./api/tools";
import parseCli from "./cli";
import { setConfig } from "./config";
import { db, initDb } from "./db";
import { routes } from "./server/routes";
import { logger } from "./utils/logger";

async function main(): Promise<void> {
	const { config } = await parseCli();
	const isDev = process.env.NODE_ENV !== "production";

	setConfig(config);
	await initDb(config.dataDir);
	await ToolService.bootstrapInternalTools();

	const server = Bun.serve({
		port: config.port,
		idleTimeout: 60,

		development: isDev ? { hmr: true, console: true } : false,

		routes: {
			// SPA entrypoint
			"/": homepage,
			// API routes
			...routes,
		},
		error(error) {
			logger.error("Unhandled server error", { error: error.message });
			return Response.json({ error: "Internal server error" }, { status: 500 });
		},
	});

	logger.info(`Server running at ${server.url}`);
	logger.info(`Data directory: ${config.dataDir}`);

	// ── Graceful shutdown ───────────────────────────────────────
	function gracefulShutdown(signal?: string): void {
		if (signal) logger.info(`Received ${signal}, shutting down…`);
		try {
			if (db) {
				db.close();
				logger.info("Database connection closed safely.");
			}
			server.stop();
		} catch (e) {
			logger.warn("Error during shutdown:", e);
		} finally {
			process.exit(0);
		}
	}

	process.once("SIGINT", () => gracefulShutdown("SIGINT"));
	process.once("SIGTERM", () => gracefulShutdown("SIGTERM"));
}

main().catch((error: unknown) => {
	const message = error instanceof Error ? error.message : String(error);
	logger.error("Fatal startup error", { error: message });
	process.exit(1);
});
