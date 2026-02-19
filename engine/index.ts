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
import { showActiveAdminKeys } from "./cli/keys";
import { setConfig } from "./config";
import { db, initDb } from "./db";
import { bootstrapAdminKeys } from "./runtime/admin-keys";
import { routes } from "./server/routes";
import { logger } from "./utils/logger";

async function main(): Promise<void> {
	const { command, config } = await parseCli();
	const isDev = process.env.NODE_ENV !== "production";

	if (command === "keys-show") {
		process.exit(await showActiveAdminKeys(config.dataDir));
	}

	setConfig(config);
	await initDb(config.dataDir);
	await bootstrapAdminKeys(config.adminKey);
	await ToolService.bootstrapInternalTools();

	const server = Bun.serve({
		port: config.port,
		idleTimeout: 60,

		development: isDev ? { hmr: true, console: true } : false,

		routes: {
			// SPA entrypoint — wildcard so Bun registers all bundled chunk/CSS
			// assets and falls back to the HTML for any un-matched SPA path.
			// API routes defined in `...routes` are more specific and win first.
			"/*": homepage,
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
	if (server.url.protocol !== "https:") {
		logger.warn(
			"Running without TLS. Admin keys are transmitted in plaintext. Use a reverse proxy with HTTPS in production.",
		);
	}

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
