# PocketAgents

Single-binary infrastructure runtime for TanStack AI.

PocketAgents gives your `useChat()` app production-ready agents, tools, RAG, monitoring, and auth — no external services required. Download one binary, run it, connect your TanStack AI client.

## Quick Start

```bash
# Download and run
./pocket-agents serve --data-dir ./my-data

# Or develop from source
bun install
bun run dev
```

## Connect with `useChat()`

```tsx
import { useChat } from "@tanstack/ai-react";
import { fetchServerSentEvents } from "@tanstack/ai";

const { messages, sendMessage } = useChat({
  connection: fetchServerSentEvents("http://localhost:4631/api/agents/MY_AGENT/chat"),
});
```

With auth:

```tsx
const { messages, sendMessage } = useChat({
  connection: fetchServerSentEvents("http://localhost:4631/api/agents/MY_AGENT/chat", {
    headers: { Authorization: "Bearer pk_client_xxx" },
  }),
});
```

## Features

- **Agents** — configure LLM model, system prompt, temperature, tool attachments, RAG knowledge
- **Tools** — HTTP proxy gateway with JSON Editor, provider keys injection, URL interpolation
- **RAG** — upload documents, chunk/embed/search, passive context injection before `chat()`
- **Monitoring** — AG-UI event timeline, run replay, token usage, tool health metrics
- **Auth** — admin/client API keys with agent-scoped access control
- **Admin Console** — built-in React SPA for managing everything

## Architecture

```
PocketAgents = resolveAgent() + chat() + toServerSentEventsResponse()
             + libsql infrastructure
             + admin console (useChat)
             + event logging (raw AG-UI → events table)
```

Three functions for the streaming pipeline. One database for everything else. One binary to ship it.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Runtime | Bun + TypeScript |
| AI | TanStack AI (`chat()`, `useChat()`, AG-UI protocol) |
| Server | `Bun.serve()` |
| Database | `@libsql/client` (local SQLite, WAL mode) |
| UI | React + TanStack Router + TanStack Query + Ant Design (Dark Theme) |
| Binary | `bun build --compile` (single executable) |

## Dev Commands

| Command | Description |
|---------|-------------|
| `bun run dev` | Dev server with HMR (`--watch`) |
| `bun run check` | Biome lint + format check |
| `bun run build` | Compile to single binary |
| `bun run typecheck` | TypeScript type checking |
| `bun run start` | Production server |

## CLI Options

```
./pocket-agents serve [options]

  --port <number>         Port (default: 4631)
  --data-dir <path>       Data directory (default: ./pa_data)
  --admin-key <key>       Enable auth (dev mode if omitted)
  --log-level <level>     debug | info | warn | error
  --help                  Show help
```

## API

### Streaming (AG-UI SSE)

```
POST /api/agents/:id/chat   → ephemeral chat stream
POST /api/agents/:id/runs   → durable run stream + event logging
GET  /api/runs/:id/replay   → replay stored events as SSE
```

### CRUD (JSON REST)

```
/api/agents, /api/models, /api/provider-keys, /api/tools
/api/collections, /api/runs, /api/admin/keys, /api/client-keys
```
