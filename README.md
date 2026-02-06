# Pocket Agents

**Single-binary AI agent runtime** — SQLite-backed, zero external infrastructure.

## Quick Start

```bash
# Install dependencies
bun install

# Development (with HMR + console echo)
bun run dev

# Production
bun run build        # → ./pocket-agents binary
./pocket-agents serve --data-dir ./my-data
```

## Tech Stack

| Layer   | Technology                        |
| ------- | --------------------------------- |
| Runtime | Bun + TypeScript                  |
| Server  | `Bun.serve()` (native routes)     |
| DB      | `bun:sqlite` + WAL                |
| UI      | React SPA (shadcn/ui planned)     |
| Binary  | `bun build --compile` (fullstack) |

**Zero runtime dependencies.** Bun's HTML import bundles the React SPA and all assets directly into the compiled executable.

## Project Structure

```
engine/
  index.ts              ← Bun.serve() entry — API routes + HTML import
  cli/index.ts          ← CLI argument parser
  config.ts             ← Global config singleton
  db/index.ts           ← SQLite setup + migrations
  modules/
    models/             ← /api/models handlers + service + types
    secrets/            ← /api/secrets handlers + service + types
  utils/
    crypto.ts           ← AES-256 encryption for secrets
    logger.ts           ← Structured logging (console + JSONL)
ui/
  index.html            ← SPA entry (Bun auto-bundles scripts/styles)
  main.tsx              ← React mount point
  App.tsx               ← Root component
  styles.css            ← Global styles
```

## Scripts

| Command            | Description                              |
| ------------------ | ---------------------------------------- |
| `bun run dev`      | Dev server with HMR (`--watch`)          |
| `bun run start`    | Production server (no HMR)               |
| `bun run build`    | Compile to single binary                 |
| `bun run check`    | Biome lint + format check                |
| `bun run format`   | Biome format (write)                     |
| `bun run typecheck`| TypeScript type checking                 |

## CLI Options

```
./pocket-agents serve [options]

  --port <number>         Port to listen on (default: 8080)
  --data-dir <path>       Data directory (default: ./pa_data)
  --encryption-key <key>  Encryption key (auto-generated if omitted)
  --help                  Show help
```

## API

```
GET  /health              → { status: "ok" }
GET  /ready               → { status: "ready" }
GET  /api/info            → { service, version, status }
GET  /api/models          → list models
POST /api/models          → create model
GET  /api/secrets         → list secrets (values masked)
POST /api/secrets         → create secret
```

## Architecture

- **Dev**: `bun --watch engine/index.ts serve` — Bun's fullstack dev server bundles the HTML import on each request, serves with HMR and sourcemaps.
- **Build**: `bun build --compile engine/index.ts --outfile pocket-agents` — Bun follows the HTML import, bundles all frontend assets, and embeds everything into one binary.
- **Run**: `./pocket-agents serve` — single file, no Node, no Bun install needed. Ships the runtime, server, API, UI, and SQLite in one executable.