# PocketAgents

Single-binary infrastructure runtime for Vercel AI SDK.

PocketAgents gives your `useChat()` app production-ready agents, tools, RAG, monitoring, and auth — no external services required. Download one binary, run it, connect your Vercel AI SDK client.

## 🚀 Quick Start

1.  **Install & Run**:
    ```bash
    bun install
    bun run dev
    ```

2.  **Initialize Superuser**:
    - Open `http://localhost:4631` in your browser.
    - You will be redirected to the **Setup Page** (first run only).
    - Create your admin account with an **email and password**.
    - You will be automatically logged in (JWT token stored in browser).

3.  **Connect Client**:
    - Use your admin credentials in the UI.
    - For API access, create a scoped API Key in Settings.

## Connect with `useChat()`

```tsx
import { useChat } from "ai/react";

const { messages, input, handleInputChange, handleSubmit } = useChat({
  api: "http://localhost:4631/api/agents/MY_AGENT/chat",
});
```

With auth:

```tsx
const { messages, input, handleInputChange, handleSubmit } = useChat({
  api: "http://localhost:4631/api/agents/MY_AGENT/chat",
  headers: { Authorization: "Bearer pk_client_xxx" },
});
```

## Features

- **Agents** — configure LLM model, system prompt, temperature, tool attachments, RAG knowledge
- **Tools** — HTTP proxy gateway with JSON Editor, provider keys injection, URL interpolation
- **RAG** — upload documents, chunk/embed/search, passive context injection before `streamText()`
- **Monitoring** — AI SDK Data Stream timeline, run replay, token usage, tool health metrics
- **Auth** — admin/client API keys with agent-scoped access control
- **Admin Console** — built-in React SPA for managing everything

## Architecture

```
PocketAgents = resolveAgent() + streamText() + toDataStreamResponse()
             + libsql infrastructure
             + admin console (useChat)
             + event logging (raw Data Stream → events table)
```

Three functions for the streaming pipeline. One database for everything else. One binary to ship it.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Runtime | Bun + TypeScript |
| AI | Vercel AI SDK (`streamText()`, `useChat()`, Data Stream protocol) |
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

## Configuration
Run with `bun dev` or the built binary.
- `--port 3000`: Set port (default 4631).
- `--data-dir ./my_data`: Set data directory.
- `--admin-key mysecret`: **Bootstrap Key**. Enables checking for `Authorization: Bearer mysecret`. Use for initial setup or recovery.
- `--log-level debug`: Set log verbosity (`debug`, `info`, `warn`, `error`).

## API

### Streaming (AI SDK Data Stream)

```
POST /api/agents/:id/chat   → chat stream (logged as run)
POST /api/agents/:id/runs   → durable run stream + event logging
GET  /api/runs/:id/replay   → replay stored events as SSE
```

### CRUD (JSON REST)

```
/api/agents, /api/models, /api/provider-keys, /api/tools
/api/collections, /api/runs, /api/admin/keys, /api/client-keys
```
