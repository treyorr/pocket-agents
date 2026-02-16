# PocketAgents PRD
## Single-Binary Infrastructure Runtime for Vercel AI SDK

**Status**: Transformation complete — polishing & security phase
**Date**: February 11, 2026
**Identity**: "PocketBase for Vercel AI SDK apps"

***

## 1. PROJECT OVERVIEW

### 1.1 One Sentence
A single-binary, libsql-backed infrastructure runtime that gives Vercel AI SDK apps production-ready agents, tools, RAG, monitoring, and auth — no external services required.

### 3.4 CLI Interface
The single binary provides a command-line interface:
- **`serve`**: Starts the Pocket Agent Runtime.
  - `--port <number>`: Port to listen on (default: 4631).
  - `--data-dir <path>`: Path to data directory (default: `./pa_data`).
  - `--encryption-key <key>`: (Optional) Master key for encryption. Auto-generated if omitted.
  - `--admin-key <key>`: (Optional) **Bootstrap / Recovery Key**. If provided, enables production auth and allows access as a Bearer token, bypassing DB auth. Omit for standard DB-based auth.
  - `--log-level <level>`: (Optional) Set logging verbosity: `debug`, `info`, `warn`, `error` (default: `info`).

### 1.2 Core Value Proposition
Vercel AI SDK provides `streamText()`, `useChat()`, streaming, and tool execution. PocketAgents provides everything else: the database, the provider key vault, the tool gateway, the knowledge base, the monitoring timeline, and the admin console. One binary. Download, run, connect your Vercel AI SDK app.

### 1.3 What PocketAgents Is NOT
PocketAgents is not an AI framework. It does not compete with Vercel AI SDK. It does not reimplement:
- The LLM ↔ tool calling loop (`streamText()` handles this)
- Message state management (`useChat()` handles this)
- Streaming protocol formatting (`toDataStreamResponse()` handles this)
- Tool approval flow (`@ai-sdk/react` handles this)

### 1.4 Target User
Backend/product engineers building AI features with Vercel AI SDK who want to delete custom infrastructure and get:
- A managed backend their `useChat()` connects to
- Durable agent config, model routing, and encrypted provider keys
- Tool registry with HTTP proxy gateway and provider key injection
- RAG knowledge bases (upload docs, get smarter agents)
- Monitoring with full Data Stream event replay
- Admin console to manage everything
- Auth (admin/client API keys) for production

### 1.5 Distribution Story
```
# Download 1 file
wget pocket-agents

# Run anywhere
./pocket-agents serve --data-dir ./my-data

# Connect from any Vercel AI SDK app
import { useChat } from "@ai-sdk/react";

const { messages, input, handleInputChange, handleSubmit } = useChat({
  api: "http://localhost:4631/api/agents/MY_AGENT/chat",
  headers: { Authorization: "Bearer pk_client_xxx" }
});
```

***

## 2. TECH STACK

```
Runtime:        Bun + TypeScript (single binary via bun build --compile)
Server:         Bun.serve() with fullstack dev server (HMR in dev)
Database:       @libsql/client (local SQLite file mode, async API, WAL)
Vector Search:  JS-side cosine similarity (Float32Array BLOBs)
AI Runtime:     Vercel AI SDK (Key) — streamText(), toDataStreamResponse()
AI UI:          @ai-sdk/react — useChat()
UI Framework:   React SPA + TanStack Router + TanStack Query
UI Components:  shadcn/ui (Radix primitives) + Tailwind CSS
Packaging:      Bun's native compiler — all assets embed into single binary
```

**Key constraints**:
- Everything bundles into **one executable** (no external services)
- **Bun.serve() is exclusive** — no Express, no Fastify
- **@libsql/client** in local file mode — async API, no bun:sqlite
- **Vercel AI SDK** is the streaming/chat/tool runtime — PocketAgents is infrastructure only
- **AI SDK Data Stream protocol** is the streaming contract — no custom SSE formats

***

## 3. ARCHITECTURE

### 3.1 The Chat Pipeline (Server-Side)

Every chat/run request follows three steps:

```
1. resolveAgent(id)     → model, tools, systemPrompts, ragContext
2. streamText({...})    → AI SDK Result
3. result.toDataStreamResponse() → Response
```

`resolveAgent()` is PocketAgents' core function. It reads the DB and assembles everything `streamText()` needs:

```ts
resolveAgent(agentId) → {
  model,          // Model provider (OpenAI, Anthropic, Gemini, Ollama) + decrypted API key
  systemPrompts,  // Agent's system prompt + passive RAG context
  tools,          // ToolRow[] → AI SDK tool definitions
  agentConfig,    // temperature, max_tokens, max_iterations
}
```

### 3.2 System Diagram

```
┌──────────────────────────────────────────────────────────────┐
│                    PocketAgents Binary                         │
│                                                               │
│  ┌─────────────────┐       ┌──────────────────────────────┐  │
│  │ Admin Console    │       │ External AI SDK Clients       │  │
│  │ useChat()        │       │ useChat({ api: '/api/...' })  │  │
│  │ TanStack Query   │       │ + Authorization header        │  │
│  └────────┬─────────┘       └───────────────┬──────────────┘  │
│           │                                  │                │
│  ┌────────▼──────────────────────────────────▼──────────────┐ │
│  │                 Bun.serve() HTTP Layer                     │ │
│  │                                                           │ │
│  │  Data Stream: POST /api/agents/:id/chat (ephemeral)       │ │
│  │              POST /api/agents/:id/runs (durable + logged)  │ │
│  │              GET  /api/runs/:id/replay (from DB)           │ │
│  │                                                           │ │
│  │  JSON REST:  /api/agents, /models, /provider-keys, /tools,      │ │
│  │              /collections, /runs, /admin/keys              │ │
│  └────────┬──────────────────────────────────────────────────┘ │
│           │                                                    │
│  ┌────────▼──────────────────────────────────────────────────┐ │
│  │        resolveAgent() + streamText() Pipeline              │ │
│  │                                                           │ │
│  │  resolveAgent(id) → model + tools + RAG + config          │ │
│  │  streamText({ model, messages, tools })                   │ │
│  │  → AI SDK Result                                          │ │
│  │  → result.toDataStreamResponse() | logAndForward()        │ │
│  └────────┬──────────────────────────────────────────────────┘ │
│           │                                                    │
│  ┌────────▼──────────────────────────────────────────────────┐ │
│  │              Infrastructure Layer (libsql)                 │ │
│  │                                                           │ │
│  │  agents │ models │ provider_keys │ tools │ agent_tools            │ │
│  │  collections │ memory_items │ memory_vectors │ files        │ │
│  │  runs │ events │ run_callbacks │ api_keys │ conversations   │ │
│  └───────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────┘
```

***

## 4. DATABASE SCHEMA

### 4.1 Models & Provider Keys
```sql
models (
  id TEXT PRIMARY KEY,
  name TEXT UNIQUE NOT NULL,        -- "gpt-4.1-turbo", "text-embedding-3-small"
  provider TEXT NOT NULL,           -- "openai", "anthropic", "google", "groq", "ollama", "openrouter", "grok", "together"
  type TEXT NOT NULL,               -- "chat", "embedding"
  provider_key_id TEXT REFERENCES provider_keys(id),
  config_json TEXT,                 -- provider-specific: base_url, api_version
  created_at INTEGER NOT NULL
);

provider_keys (
  id TEXT PRIMARY KEY,
  name TEXT UNIQUE NOT NULL,
  value BLOB NOT NULL,              -- AES-256 encrypted
  description TEXT,
  created_at INTEGER NOT NULL
);
```

### 4.2 Agents
```sql
agents (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  chat_model_id TEXT NOT NULL REFERENCES models(id),
  knowledge_collection_id TEXT REFERENCES collections(id),
  config_json TEXT,                 -- system_prompt, temperature, max_tokens, top_p, max_iterations
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
```

### 4.3 Collections (RAG Knowledge Bases)
```sql
collections (
  id TEXT PRIMARY KEY,
  name TEXT UNIQUE NOT NULL,
  description TEXT,
  embedding_model_id TEXT NOT NULL REFERENCES models(id),
  embedding_dimensions INTEGER,
  item_count INTEGER DEFAULT 0,
  created_at INTEGER NOT NULL
);

memory_items (
  id INTEGER PRIMARY KEY,
  collection_id TEXT NOT NULL REFERENCES collections(id),
  content TEXT NOT NULL,
  metadata_json TEXT,
  file_id TEXT,
  created_at INTEGER NOT NULL
);

memory_vectors (
  rowid INTEGER PRIMARY KEY,
  memory_item_id INTEGER NOT NULL REFERENCES memory_items(id),
  embedding BLOB NOT NULL           -- Float32Array → BLOB
);

files (
  id TEXT PRIMARY KEY,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  collection_id TEXT NOT NULL REFERENCES collections(id),
  storage_path TEXT NOT NULL,
  ingestion_status TEXT DEFAULT 'pending',
  chunk_count INTEGER DEFAULT 0,
  error_message TEXT,
  created_at INTEGER NOT NULL
);
```

### 4.4 Tools
```sql
tools (
  id TEXT PRIMARY KEY,
  name TEXT UNIQUE NOT NULL,
  description TEXT NOT NULL,
  parameters_json TEXT NOT NULL,    -- JSON Schema
  type TEXT NOT NULL,               -- "http" or "internal"
  config_json TEXT NOT NULL,        -- http: {url, method, headers, timeout_ms}
  requires_approval BOOLEAN DEFAULT 0,
  created_at INTEGER NOT NULL
);

agent_tools (
  agent_id TEXT NOT NULL REFERENCES agents(id),
  tool_id TEXT NOT NULL REFERENCES tools(id),
  PRIMARY KEY (agent_id, tool_id)
);
```

### 4.5 Runs & Events
```sql
runs (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL REFERENCES agents(id),
  input_json TEXT NOT NULL,
  output_json TEXT,
  status TEXT NOT NULL,             -- pending, running, awaiting_approval, completed, failed
  pending_tool_call_json TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Raw Data Stream event log (no translation layer)
events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  type TEXT NOT NULL,               -- Data Stream event types
  payload_json TEXT NOT NULL,       -- Full serialized event
  created_at INTEGER NOT NULL
);

run_callbacks (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES runs(id),
  callback_url TEXT NOT NULL,
  include_full_timeline BOOLEAN DEFAULT 0,
  retry_count INTEGER DEFAULT 0,
  retry_max INTEGER DEFAULT 3,
  status TEXT DEFAULT 'pending',
  error_message TEXT,
  created_at INTEGER NOT NULL,
  completed_at INTEGER
);
```

### 4.6 Conversations (Multi-Turn Chat Persistence)
```sql
conversations (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  title TEXT,
  messages_json TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
```

### 4.7 API Keys
```sql
api_keys (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  key_hash TEXT UNIQUE NOT NULL,
  key_prefix TEXT NOT NULL,
  scope TEXT NOT NULL,              -- "admin" or "client"
  agent_ids_json TEXT,              -- client: ["agent_123"], admin: null
  created_at INTEGER NOT NULL,
  last_used_at INTEGER,
  revoked_at INTEGER
);
```

***

## 5. API SPECIFICATION

### 5.1 Streaming Endpoints (AI SDK Data Stream Protocol)

These endpoints return a standardized data stream and are consumable by `useChat()`.

```
POST /api/agents/:id/chat
  Body: { messages: CoreMessage[] }
  Response: AI SDK Data Stream (logged as run for monitoring)
  Auth: admin key OR client key scoped to agent

POST /api/agents/:id/runs
  Body: { input: { message: string }, callback_url?: string, stream?: boolean }
  Response: AI SDK Data Stream + events persisted to DB (durable)
  Auth: admin key OR client key scoped to agent

GET /api/runs/:id/replay
  Response: AI SDK Data Stream from stored events (replay)
  Auth: admin key OR client key scoped to agent
```

**Data Stream Wire Format** (produced by `toDataStreamResponse()`):
```
0: "Hello"\n
1: " world"\n
d: {"finishReason":"stop","usage":{"promptTokens":10,"completionTokens":5}}\n
```

### 5.2 CRUD Endpoints (JSON REST)

```
Models & Provider Keys:
  POST   /api/models              → { modelId }
  GET    /api/models              → ModelRow[]
  DELETE /api/models/:id          → 204
  POST   /api/provider-keys       → { keyId }
  GET    /api/provider-keys       → ProviderKeyRow[] (values masked)
  DELETE /api/provider-keys/:id   → 204 | 409 (if linked to models)

Agents:
  POST   /api/agents              → { agentId }
  GET    /api/agents              → AgentRow[]
  GET    /api/agents/:id          → AgentRow
  PATCH  /api/agents/:id          → AgentRow
  DELETE /api/agents/:id          → 204

Collections:
  POST   /api/collections         → { collectionId }
  GET    /api/collections         → CollectionRow[]
  GET    /api/collections/:id     → CollectionRow
  PATCH  /api/collections/:id     → CollectionRow
  DELETE /api/collections/:id     → 204
  POST   /api/collections/:id/search → { results: SearchResult[] }
  POST   /api/collections/:id/files  → { fileId, status }
  DELETE /api/files/:id           → 204
  POST   /api/files/:id/retry     → 204

Tools:
  POST   /api/tools               → { toolId } (HTTP type only)
  GET    /api/tools               → ToolRow[]
  GET    /api/tools/:id           → ToolRow
  PATCH  /api/tools/:id           → ToolRow (update description, params, config, approval)
  DELETE /api/tools/:id           → 204 | 403 (internal tools cannot be deleted)
  POST   /api/tools/:id/test      → { result, duration_ms }
  POST   /api/agents/:id/tools    → 204 (attach)
  DELETE /api/agents/:id/tools/:toolId → 204 (detach)

Runs:
  GET    /api/runs                → RunRow[]
  GET    /api/runs/:id            → RunRow
  GET    /api/runs/:id/events     → EventRow[]
  DELETE /api/runs/:id            → 204
  POST   /api/runs/:id/approve    → { status: "running" }
  POST   /api/runs/:id/reject     → { status: "failed" }

API Keys:
  POST   /api/admin/keys          → { keyId, rawKey }
  GET    /api/admin/keys          → KeyRow[]
  DELETE /api/admin/keys/:id      → 204
  POST   /api/client-keys         → { keyId, rawKey }
  GET    /api/client-keys         → KeyRow[]
  DELETE /api/client-keys/:id     → 204
```

### 5.3 Tool Execution

PocketAgents acts as a **secure API gateway** for tool calls:
- HTTP tools: user-created, proxy with URL interpolation + provider keys injection + JSON Schema validation
- Internal tools: runtime-provided (`search_memory`, `list_tools`, `list_collections`), cannot be deleted
- All tools: `toolDefinition({ inputSchema, needsApproval }).server(executeFn)`
- Schema validation before any external HTTP call (fail fast)
- Network Inspector: request/response headers visible in UI (keys sanitized)
- Tool creation restricted to HTTP type — internal tools are provided by the runtime
- Internal tools are editable (description, parameters, approval) but never deletable
- **JSON Editor**: Built-in syntax highlighting, formatting, and validation for all JSON fields (headers, params, config)

### 5.4 Tool Approval (HITL)

**Streaming chat** (client connected): AI SDK native flow.
- `needsApproval: true` -> `useChat` surfaces the tool call for user approval.
- Client calls `addToolResult({ toolCallId, result: ... })` after user action.
- No PocketAgents-specific endpoints needed.

**Async runs** (no client): Server-side approval.
- `POST /api/runs/:id/approve` with optional `payload_json` override
- `POST /api/runs/:id/reject` with optional reason
- Monitoring page shows approval queue with JSON editor

***

## 6. MONITORING & OBSERVABILITY

### 6.1 Events = Raw Data Stream

The `events` table stores serialized Data Stream events from durable runs. No translation layer, no custom event types. Metrics are derived from these events.

### 6.2 Metrics from Events

No separate metrics tables. Metrics are derived from AG-UI event queries:

```sql
-- Token usage
SELECT SUM(json_extract(payload_json, '$.usage.promptTokens')) FROM events WHERE type = 'RUN_FINISHED';

-- Tool success rate
SELECT json_extract(payload_json, '$.toolName'), COUNT(*) FROM events WHERE type = 'TOOL_CALL_END' GROUP BY 1;

-- Agent success rate
SELECT agent_id, COUNT(*) FILTER (WHERE status = 'completed') * 100.0 / COUNT(*) FROM runs GROUP BY 1;
```

### 6.3 Stream Replay

`GET /api/runs/:id/replay` streams stored events as SSE. The monitoring page can replay any run with the exact same UI as the live session (streaming text, tool call cards, thinking indicators).

### 6.4 Application Logs

```
./data/logs/app.jsonl    # Server startup, errors, warnings (JSONL)
```

***

## 7. UI SPECIFICATION (Admin Console)

### 7.1 Chat
Uses `@ai-sdk/react`

### 7.2 Pages

**Dashboard**: Summary cards (agents, runs 24h, failures, awaiting approval), quick links, recent runs with status badges.

**Agents**: List + detail with tabs:
- **Chat** — `<ChatPanel>` using `useChat()` with streaming tokens, tool call cards, inline approval
- **Tools** — attach/detach tools, HITL badge, auto-attached `search_memory`
- **Overview** — model card, config, system prompt, timestamps

**Knowledge**: Collections grid + detail with tabs:
- **Documents** — drag-and-drop upload, ingestion status polling, file delete/retry
- **RAG Search Tester** — query input, top-k selector, similarity score badges

**Tools**: List + detail with tabs:
- **Overview** — config, parameters schema, type/approval badges, "System" badge for internal tools
- **Edit** — editable description, parameters, config (HTTP only), approval settings
- **Playground** — auto-generated form from JSON Schema, execute, Network Inspector (HTTP tools only)

**Monitoring**: Runs list + detail with tabs:
- **Approval** (if awaiting) — tool call details, JSON payload editor, approve/reject
- **Timeline** — AG-UI event rendering with type-specific icons, color-coded badges
- **Details** — input/output JSON
- **Replay** — "Replay" button on completed/failed runs opens streaming replay dialog

**Settings**: Four sections:
- **Provider API Keys** — encrypted API keys for external LLM/Tool providers (OpenAI, Anthropic, etc.)
- **Models** — LLM model registration linked to provider API keys
- **PocketAgents API Keys** — Admin/Client keys for accessing this application's API
- **System Info** — Version, environment, health status

***

## 8. AUTH

- **Dev mode** (no `--admin-key`): all routes open
- **Prod mode** (`--admin-key` set): strict enforcement
  - Admin key → full CRUD access to everything
  - Client key → scoped to specific `agent_ids` (chat/runs only)
- Chat/streaming endpoints pass auth via `fetchServerSentEvents()` headers
- Provider keys encrypted at rest (AES-256), decrypted only for tool execution

***

## 9. CONFIGURATION

```bash
# Dev mode
./pocket-agents serve --data-dir ./data --port 4631 --log-level debug

# Production
./pocket-agents serve --data-dir ./data --port 4631 --admin-key mykey123 --log-level info
```

***

## 10. NON-GOALS

- Visual agent builder or workflow DSL
- Multi-node clustering
- External database integrations
- Complex RBAC (admin/client split is sufficient)
- Local script execution (HTTP tools only)
- Reimplementing anything Vercel AI SDK already provides

***

## 11. SUCCESS METRICS

**Technical**: Single binary < 100MB. Startup < 2s. 1000 runs/day. Vector search < 100ms on 10k items.

**User**: Developer connects `useChat()` to PocketAgents in 5 minutes. Backend engineer deletes custom agent infrastructure.
