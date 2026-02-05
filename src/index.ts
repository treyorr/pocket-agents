import { staticPlugin } from "@elysiajs/static";
import { Elysia } from "elysia";
import parseCli from "./cli";
import { setConfig } from "./config";
import { db, initDb } from "./db";
import { models } from "./modules/models";
import { secrets } from "./modules/secrets";
import { logger } from "./utils/logger";

const { config } = await parseCli();

async function serve() {
	// Initialize global config
	setConfig(config);

	// Initialize database
	initDb(config.dataDir);

	const app = new Elysia()
		.use(staticPlugin())
		.get("/health", () => ({ status: "ok" }))
		.get("/ready", () => ({ status: "ready" }))
		.get("/", () => ({
			service: "pocket-agents",
			version: "0.1.0",
			status: "running",
		}))
		.group("/api", (app) => app.use(models).use(secrets));

	// Await the server startup so errors surface and we can use returned server for shutdown
	const server = app.listen({ port: config.port });

	logger.info(`Agent Runtime is running at http://localhost:${config.port}`);
	logger.info(`Data directory: ${config.dataDir}`);

	// Graceful shutdown handler (Bun-only)
	const gracefulShutdown = async (signal?: string) => {
		if (signal) logger.info(`Received ${signal}, shutting down…`);
		try {
			// WAL checkpoint
			if (db) {
				db.run("PRAGMA wal_checkpoint(FULL);");
				db.close();
				logger.info("Database connection closed safely.");
			}
			await server.stop(); // Bun's server exposes stop() returning a Promise
		} catch (e) {
			logger.warn("Error during shutdown:", e);
		} finally {
			process.exit(0);
		}
	};

	process.once("SIGINT", () => gracefulShutdown("SIGINT"));
	process.once("SIGTERM", () => gracefulShutdown("SIGTERM"));
}

// Start the application (command is validated by parseCli)
serve().catch((err) => {
	logger.error(err);
	process.exit(1);
});
