# PocketAgents PRD
## Single-Binary Infrastructure Runtime for TanStack AI

**Status**: Transformation complete — polishing & security phase
**Date**: February 11, 2026
**Identity**: "PocketBase for TanStack AI apps"

***

## 1. PROJECT OVERVIEW

### 1.1 One Sentence
A single-binary, libsql-backed infrastructure runtime that gives TanStack AI apps production-ready agents, tools, RAG, monitoring, and auth — no external services required.

### 1.2 Core Value Proposition
TanStack AI provides `chat()`, `useChat()`, streaming, and tool execution. PocketAgents provides everything else: the database, the provider key vault, the tool gateway, the knowledge base, the monitoring timeline, and the admin console. One binary. Download, run, connect your TanStack AI app.

### 1.3 What PocketAgents Is NOT
PocketAgents is not an AI framework. It does not compete with TanStack AI. It does not reimplement:
- The LLM ↔ tool calling loop (`chat()` with `agentLoopStrategy` handles this)
- Message state management (`useChat()` handles this)
- Streaming protocol formatting (`toServerSentEventsResponse()` handles this)
- Tool approval flow (`addToolApprovalResponse()` handles this)

### 1.4 Target User
Backend/product engineers building AI features with TanStack AI who want to delete custom infrastructure and get:
- A managed backend their `useChat()` connects to
- Durable agent config, model routing, and encrypted provider keys
- Tool registry with HTTP proxy gateway and provider key injection
- RAG knowledge bases (upload docs, get smarter agents)
- Monitoring with full AG-UI event replay
- Admin console to manage everything
- Auth (admin/client API keys) for production

### 1.5 Distribution Story
```
# Download 1 file
wget pocket-agents

# Run anywhere
./pocket-agents serve --data-dir ./my-data

# Connect from any TanStack AI app
import { useChat } from "@tanstack/ai-react";
import { fetchServerSentEvents } from "@tanstack/ai";

const { messages, sendMessage } = useChat({
  connection: fetchServerSentEvents("http://localhost:4631/api/agents/MY_AGENT/chat", {
    headers: { Authorization: "Bearer pk_client_xxx" }
  }),
});
```

***

## 2. TECH STACK

```
Runtime:        Bun + TypeScript (single binary via bun build --compile)
Server:         Bun.serve() with fullstack dev server (HMR in dev)
Database:       @libsql/client (local SQLite file mode, async API, WAL)
Vector Search:  JS-side cosine similarity (Float32Array BLOBs)
AI Runtime:     TanStack AI — chat(), toolDefinition(), toServerSentEventsResponse()
AI UI:          @tanstack/ai-react — useChat(), fetchServerSentEvents()
UI Framework:   React SPA + TanStack Router + TanStack Query
UI Components:  shadcn/ui (Radix primitives) + Tailwind CSS
Packaging:      Bun's native compiler — all assets embed into single binary
```

**Key constraints**:
- Everything bundles into **one executable** (no external services)
- **Bun.serve() is exclusive** — no Express, no Fastify
- **@libsql/client** in local file mode — async API, no bun:sqlite
- **TanStack AI** is the streaming/chat/tool runtime — PocketAgents is infrastructure only
- **AG-UI protocol** is the streaming contract — no custom SSE formats

***

## 3. ARCHITECTURE

### 3.1 The Chat Pipeline (Server-Side)

Every chat/run request follows three steps:

```
1. resolveAgent(id)     → adapter, tools, systemPrompts, ragContext
2. chat({...})          → AsyncIterable<AGUIEvent>
3. toServerSentEventsResponse(stream) → Response
```

`resolveAgent()` is PocketAgents' core function. It reads the DB and assembles everything TanStack AI's `chat()` needs:

```ts
resolveAgent(agentId) → {
  adapter,        // Provider adapter (OpenAI, Anthropic, Gemini, Ollama) + decrypted API key
  systemPrompts,  // Agent's system prompt + passive RAG context
  tools,          // ToolRow[] → toolDefinition().server() array (HTTP proxy + internal)
  agentConfig,    // temperature, max_tokens, max_iterations
}
```

### 3.2 System Diagram

```
┌──────────────────────────────────────────────────────────────┐
│                    PocketAgents Binary                         │
│                                                               │
│  ┌─────────────────┐       ┌──────────────────────────────┐  │
│  │ Admin Console    │       │ External TanStack AI Clients  │  │
│  │ useChat()        │       │ useChat() + fetchSSE()        │  │
│  │ TanStack Query   │       │ + Authorization header        │  │
│  └────────┬─────────┘       └───────────────┬──────────────┘  │
│           │                                  │                │
│  ┌────────▼──────────────────────────────────▼──────────────┐ │
│  │                 Bun.serve() HTTP Layer                     │ │
│  │                                                           │ │
│  │  AG-UI SSE:  POST /api/agents/:id/chat (ephemeral)        │ │
│  │              POST /api/agents/:id/runs (durable + logged)  │ │
│  │              GET  /api/runs/:id/replay (from DB)           │ │
│  │                                                           │ │
│  │  JSON REST:  /api/agents, /models, /provider-keys, /tools,      │ │
│  │              /collections, /runs, /admin/keys              │ │
│  └────────┬──────────────────────────────────────────────────┘ │
│           │                                                    │
│  ┌────────▼──────────────────────────────────────────────────┐ │
│  │          resolveAgent() + chat() Pipeline                  │ │
│  │                                                           │ │
│  │  resolveAgent(id) → adapter + tools + RAG + config        │ │
│  │  chat({ adapter, messages, tools, stream: true })         │ │
│  │  → AsyncIterable<AGUIEvent>                               │ │
│  │  → toServerSentEventsResponse(stream) | logAndForward()   │ │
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
  provider TEXT NOT NULL,           -- "openai", "anthropic", "google", "groq", "ollama"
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

-- Raw AG-UI event log (no translation layer)
events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  type TEXT NOT NULL,               -- AG-UI event types: RUN_STARTED, TEXT_MESSAGE_CONTENT, TOOL_CALL_START, etc.
  payload_json TEXT NOT NULL,       -- Full serialized AGUIEvent
  created_at INTEGER NOT NULL       -- event.timestamp from AG-UI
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

### 5.1 Streaming Endpoints (AG-UI SSE Protocol)

These endpoints return `Content-Type: text/event-stream` and are consumable by `useChat()` + `fetchServerSentEvents()`.

```
POST /api/agents/:id/chat
  Body: { messages: ModelMessage[] }
  Response: AG-UI SSE stream (ephemeral, no DB logging)
  Auth: admin key OR client key scoped to agent

POST /api/agents/:id/runs
  Body: { input: { message: string }, callback_url?: string, stream?: boolean }
  Response: AG-UI SSE stream + events persisted to DB (durable)
  Auth: admin key OR client key scoped to agent

GET /api/runs/:id/replay
  Response: AG-UI SSE stream from stored events (replay)
  Auth: admin key OR client key scoped to agent
```

**SSE Wire Format** (produced by `toServerSentEventsResponse()`):
```
data: {"type":"RUN_STARTED","runId":"run_abc","timestamp":1701234567890}\n\n
data: {"type":"TEXT_MESSAGE_START","messageId":"msg_1","role":"assistant"}\n\n
data: {"type":"TEXT_MESSAGE_CONTENT","messageId":"msg_1","delta":"Hello","content":"Hello"}\n\n
data: {"type":"TEXT_MESSAGE_END","messageId":"msg_1"}\n\n
data: {"type":"RUN_FINISHED","finishReason":"stop","usage":{...}}\n\n
data: [DONE]\n\n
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

**Streaming chat** (client connected): TanStack AI native flow.
- `needsApproval: true` → AG-UI stream emits `approval-requested` state
- Client calls `addToolApprovalResponse({ id, approved })` via `useChat()`
- No PocketAgents-specific endpoints needed

**Async runs** (no client): Server-side approval.
- `POST /api/runs/:id/approve` with optional `payload_json` override
- `POST /api/runs/:id/reject` with optional reason
- Monitoring page shows approval queue with JSON editor

***

## 6. MONITORING & OBSERVABILITY

### 6.1 Events = Raw AG-UI

The `events` table stores serialized AG-UI events from durable runs. No translation layer, no custom event types.

```
AG-UI Event Type     → Monitoring UI Rendering
─────────────────────────────────────────────
RUN_STARTED          → Header with run ID + timestamp
TEXT_MESSAGE_*       → Accumulated text display
TOOL_CALL_START      → Tool name + "executing..." badge
TOOL_CALL_ARGS       → Arguments preview (streaming JSON)
TOOL_CALL_END        → Result card (success/error + duration)
STEP_START/FINISHED  → Thinking/reasoning collapsible
RUN_FINISHED         → Completion badge + token usage stats
RUN_ERROR            → Error details card
```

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
Uses `@tanstack/ai-react` `useChat()` with `fetchServerSentEvents()` against own endpoints. Renders `UIMessage.parts` — text (markdown), thinking (collapsible), tool calls (state-aware cards with approval inline).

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
- Reimplementing anything TanStack AI already provides

***

## 11. SUCCESS METRICS

**Technical**: Single binary < 100MB. Startup < 2s. 1000 runs/day. Vector search < 100ms on 10k items.

**User**: Developer connects `useChat()` to PocketAgents in 5 minutes. Backend engineer deletes custom agent infrastructure.
