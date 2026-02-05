import homepage from "../ui/index.html";
import parseCli from "./cli";
import { setConfig } from "./config";
import { db, initDb } from "./db";
import { handleModelCreate, handleModelList } from "./modules/models";
import { handleSecretCreate, handleSecretList } from "./modules/secrets";
import { logger } from "./utils/logger";

const { config } = await parseCli();

// Initialize global config and database
setConfig(config);
initDb(config.dataDir);

const server = Bun.serve({
	port: config.port,

	// Bun handles the HTML import — it bundles all <script> and <link> assets
	// and embeds them into the binary at compile time. Zero manual work.
	routes: {
		// ── UI ──────────────────────────────────────────────
		"/": homepage,

		// ── Health / Info ───────────────────────────────────
		"/health": {
			GET: () => Response.json({ status: "ok" }),
		},
		"/ready": {
			GET: () => Response.json({ status: "ready" }),
		},
		"/api/info": {
			GET: () =>
				Response.json({
					service: "pocket-agents",
					version: "0.1.0",
					status: "running",
				}),
		},

		// ── Models ──────────────────────────────────────────
		"/api/models": {
			GET: handleModelList,
			POST: handleModelCreate,
		},

		// ── Secrets ─────────────────────────────────────────
		"/api/secrets": {
			GET: handleSecretList,
			POST: handleSecretCreate,
		},
	},

	// Development mode: HMR, sourcemaps, console echo from browser
	development: process.env.NODE_ENV !== "production",

	// Fallback for unmatched routes — SPA client-side routing
	fetch(req) {
		const url = new URL(req.url);

		// API 404
		if (url.pathname.startsWith("/api/")) {
			return Response.json({ error: "Not found" }, { status: 404 });
		}

		// SPA fallback: serve the homepage HTML for any non-API path
		// so the React client-side router can handle it.
		// The `homepage` import is already an HTML route handler — re-serve it.
		return new Response("<!DOCTYPE html><html><head><meta http-equiv=\"refresh\" content=\"0;url=/\"></head></html>", {
			headers: { "Content-Type": "text/html" },
		});
	},
});

logger.info(`🚀 Server running at http://localhost:${server.port}`);
logger.info(`📁 Data directory: ${config.dataDir}`);

// ── Graceful shutdown ───────────────────────────────────────
const gracefulShutdown = async (signal?: string) => {
	if (signal) logger.info(`Received ${signal}, shutting down…`);
	try {
		if (db) {
			db.run("PRAGMA wal_checkpoint(FULL);");
			db.close();
			logger.info("Database connection closed safely.");
		}
		server.stop();
	} catch (e) {
		logger.warn("Error during shutdown:", e);
	} finally {
		process.exit(0);
	}
};

process.once("SIGINT", () => gracefulShutdown("SIGINT"));
process.once("SIGTERM", () => gracefulShutdown("SIGTERM"));
