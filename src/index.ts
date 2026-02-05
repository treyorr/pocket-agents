import { Elysia } from "elysia";
import parseCli from "./cli";

const { command, config } = await parseCli();

async function serve() {
	const app = new Elysia()
		.get("/health", () => ({ status: "ok" }))
		.get("/", () => ({
			service: "pocket-agents",
			version: "0.1.0",
			status: "running",
		}));

	// Await the server startup so errors surface and we can use returned server for shutdown
	const server = await app.listen({ port: config.port });

	console.log(`🦊 Agent Runtime is running at http://localhost:${config.port}`);
	console.log(`📂 Data directory: ${config.dataDir}`);

	// Graceful shutdown handler (Bun-only)
	const gracefulShutdown = async (signal?: string) => {
		if (signal) console.log(`🛑 Received ${signal}, shutting down…`);
		try {
			await server.stop(); // Bun's server exposes stop() returning a Promise
		} catch (e) {
			console.warn("Error during shutdown:", e);
		} finally {
			process.exit(0);
		}
	};

	process.once("SIGINT", () => gracefulShutdown("SIGINT"));
	process.once("SIGTERM", () => gracefulShutdown("SIGTERM"));
}

// Command routing
switch (command) {
	case "serve":
		serve().catch((err) => {
			console.error(err);
			process.exit(1);
		});
		break;
	default:
		console.error("Unknown command:", command);
		console.log("\nUsage:");
		console.log("  pocket-agents serve [options]");
		console.log("\nOptions:");
		console.log("  --port <number>       Port to listen on (default: 8080)");
		process.exit(1);
}
