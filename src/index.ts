import { Elysia } from "elysia";
import { parseArgs } from "util";

// Parse command-line arguments
const { values, positionals } = parseArgs({
  args: Bun.argv,
  options: {
    port: {
      type: "string",
    },
    "data-dir": {
      type: "string",
    },
    "encryption-key": {
      type: "string",
    },
    "log-level": {
      type: "string",
    },
  },
  strict: true,
  allowPositionals: true,
});

// Get the command (first positional argument after script name)
const command = positionals[0] || "serve";

// Parse configuration with defaults
const config = {
  port: parseInt(values.port as string) || 8080,
  dataDir: (values["data-dir"] as string) || "./data",
  encryptionKey: (values["encryption-key"] as string) || "",
  logLevel: (values["log-level"] as string) || "info",
};

// Validate encryption key in production
if (!config.encryptionKey) {
  console.warn(
    "⚠️  Warning: No encryption key provided. Use --encryption-key for production."
  );
}

async function serve() {
  const app = new Elysia()
    .get("/health", () => ({ status: "ok" }))
    .get("/", () => ({
      service: "agent-runtime",
      version: "0.1.0",
      status: "running",
    }))
    .listen(config.port);

  console.log(
    `🦊 Agent Runtime is running at http://${app.server?.hostname}:${app.server?.port}`
  );
  console.log(`📂 Data directory: ${config.dataDir}`);
  console.log(`📊 Log level: ${config.logLevel}`);
}

// Command routing
switch (command) {
  case "serve":
    serve().catch(console.error);
    break;
  default:
    console.log("Unknown command:", command);
    console.log("\nUsage:");
    console.log("  bun run src/index.ts serve [options]");
    console.log("\nOptions:");
    console.log("  --port <number>           Port to listen on (default: 8080)");
    console.log("  --data-dir <path>         Data directory (default: ./data)");
    console.log(
      "  --encryption-key <key>    Encryption key for secrets (required for production)"
    );
    console.log("  --log-level <level>       Log level (default: info)");
    process.exit(1);
}
