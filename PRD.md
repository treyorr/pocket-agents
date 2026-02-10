# Agent Runtime PRD
## "PocketBase for AI Agents" - Single Binary Production Runtime

**Status**: Bug-fix pass complete — All milestones done, 15 UI/API fixes applied, regression testing + RAG chat integration remaining  
**Author**: Collaborative Design (Perplexity + You)  
**Date**: February 5, 2026 (updated Feb 9, 2026 — post bug-fix pass)  
**Target**: 2-3 month MVP timeline

***

## 1. PROJECT OVERVIEW

### 1.1 One Sentence
A single-binary, SQLite-backed runtime that gives developers production-ready AI agents with durable state, memory, tools, and observability—no external infrastructure required.

### 1.2 Core Value Proposition
Replace the custom "agent backend stack" (queues + DB + vector store + logging + glue code) with one executable that developers run locally or deploy anywhere.

### 1.3 Target User
Backend/product engineers building 1-3 production agents (internal copilots, SaaS assistants) who want to delete fragile custom infra and get:
- HTTP API to run agents
- Durable state and memory
- Tool execution with full logging
- Web console to debug everything
- **Full Agent Lifecycle**: Versioning, rollbacks, and performance metrics
- **Passive Memory**: Attach docs and they "just work" (RAG)


### 1.4 Distribution Story
```
# Download 1 file
wget pocket-agents

# Run anywhere
./pocket-agents serve --data-dir ./my-agent-data
# → API: localhost:8080/api/...
# → Console: localhost:8080/
# → SQLite: ./my-agent-data/runtime.db
```

***

## 2. TECH STACK (Single Executable)

```
Runtime: Bun + TypeScript (single binary via `bun build --compile`)
Server: Bun.serve() with Bun's fullstack dev server (auto-reload on file changes)
DB: @libsql/client (local SQLite file mode via libSQL, async API)
Vector Search: JS-side cosine similarity (embeddings stored as BLOBs)
Agent Engine: TanStack AI (provider adapters), runtime-owned tool calling
UI: React SPA (TypeScript), bundled as static assets in executable
UI Routing: TanStack Router (client-side)
UI Data: lightweight hooks (custom `use*`), TanStack Query optional later
Tool Execution: HTTP fetch() + Bun.spawn() local scripts + internal TS functions + MCP (v1.1)
Packaging: Bun's native executable bundler — all assets (HTML, CSS, JS) embed into single binary
```

**Key Constraints**:
- Everything bundles into **one executable** (no external services for v1)
- **Bun.serve() is exclusive** — native HTTP, Bun's fullstack dev server for HMR
- **@libsql/client** in local file mode (`file:` URL) — fully async DB API, no native addon hassle
- **No application framework** (Elysia removed per v1 scope) — pure Bun.serve route handlers
- **React client-side only** — no SSR, TanStack Router for navigation
- **TanStack AI** — leveraging full streaming & reasoning capabilities
- **shadcn/ui** for component library


***

## 3. DATABASE SCHEMA (Updated with Models + Secrets)

### 3.1 Models Table (Centralized LLM Management)
```sql
models (
  id TEXT PRIMARY KEY,
  name TEXT UNIQUE NOT NULL,        -- "gpt-4.1-turbo", "text-embedding-3-small"
  provider TEXT NOT NULL,           -- "openai", "anthropic", "voyage", "ollama"
  type TEXT NOT NULL,               -- "chat", "embedding"
  secret_id TEXT REFERENCES secrets(id),
  config_json TEXT,                 -- provider-specific settings
  created_at INTEGER NOT NULL
);
```

### 3.2 Secrets Table (Encrypted API Keys)
```sql
secrets (
  id TEXT PRIMARY KEY,
  name TEXT UNIQUE NOT NULL,        -- "openai_prod", "anthropic_dev"
  value BLOB NOT NULL,              -- AES-256 encrypted
  description TEXT,
  created_at INTEGER NOT NULL
);
```

### 3.3 Collections (Knowledge Bases - Own Embeddings)
```sql
collections (
  id TEXT PRIMARY KEY,
  name TEXT UNIQUE NOT NULL,
  description TEXT,
  embedding_model_id TEXT NOT NULL REFERENCES models(id),  -- "text-embedding-3-small"
  item_count INTEGER DEFAULT 0,
  created_at INTEGER NOT NULL
);
```

### 3.4 Agents (Reference Models + Collections)
```sql
agents (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  chat_model_id TEXT NOT NULL REFERENCES models(id),       -- "gpt-4.1-turbo"
  knowledge_collection_id TEXT REFERENCES collections(id),
  config_json TEXT,               -- temperature, max_tokens, system_prompt
  version INTEGER DEFAULT 1,      -- auto-incremented on major config changes
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

```

### 3.5 Core Operational Tables
```sql
-- Runs (state machine)
runs (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL REFERENCES agents(id),
  input_json TEXT NOT NULL,
  output_json TEXT,
  status TEXT NOT NULL,           -- pending, running, waiting, awaiting_approval, completed, failed
  pending_tool_call_json TEXT,    -- HITL: serialized tool call awaiting human approval
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Events (append-only timeline)
events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id TEXT REFERENCES runs(id),
  type TEXT NOT NULL,             -- "llm_call", "tool_call", "memory_search"
  level TEXT DEFAULT 'info',
  payload_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- Tools (Webhook-Only: HTTP or Internal)
tools (
  id TEXT PRIMARY KEY,
  name TEXT UNIQUE NOT NULL,
  description TEXT NOT NULL,
  parameters_json TEXT NOT NULL,  -- JSON Schema (OpenAI function calling)
  type TEXT NOT NULL,             -- "http" or "internal" (no local scripts)
  config_json TEXT NOT NULL,      -- http: {url, method, headers, timeout_ms?}
  requires_approval BOOLEAN DEFAULT 0,  -- HITL: pause run before execution
  created_at INTEGER NOT NULL
);

-- Agent-Tool relationship
agent_tools (
  agent_id TEXT NOT NULL REFERENCES agents(id),
  tool_id TEXT NOT NULL REFERENCES tools(id),
  PRIMARY KEY (agent_id, tool_id)
);

-- Memory items
memory_items (
  id INTEGER PRIMARY KEY,
  collection_id TEXT NOT NULL REFERENCES collections(id),
  content TEXT NOT NULL,
  metadata_json TEXT,
  file_id TEXT,                   -- links to source file
  created_at INTEGER NOT NULL
);

-- Raw files
files (
  id TEXT PRIMARY KEY,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  collection_id TEXT NOT NULL REFERENCES collections(id),
  storage_path TEXT NOT NULL,     -- ./data/files/{id}
  metadata_json TEXT,
  ingestion_status TEXT DEFAULT 'pending',  -- pending, processing, completed, failed
  created_at INTEGER NOT NULL
);

-- Vectors (BLOB storage, JS-side cosine similarity)
memory_vectors (
  rowid INTEGER PRIMARY KEY,
  memory_item_id INTEGER NOT NULL REFERENCES memory_items(id),
  embedding BLOB NOT NULL           -- Float32Array serialised to BLOB
);

-- API Keys (PocketBase-Style Admin/Client Roles)
api_keys (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,              -- "dashboard_admin", "support_bot_client"
  key_hash TEXT UNIQUE NOT NULL,   -- SHA-256 hash of the raw key (never stored plain)
  key_type TEXT NOT NULL,          -- "admin" or "client"
  scope_json TEXT,                 -- client: {"agent_ids": ["agent_123"]}, admin: null
  last_used_at INTEGER,
  created_at INTEGER NOT NULL
);

-- Run Callbacks (Async "Fire-and-Forget" Integration)
run_callbacks (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES runs(id),
  callback_url TEXT NOT NULL,      -- URL to POST result when run completes
  include_full_timeline BOOLEAN DEFAULT 0,  -- POST full events array or just output?
  retry_count INTEGER DEFAULT 0,   -- attempts so far
  retry_max INTEGER DEFAULT 3,     -- max retries before giving up
  status TEXT DEFAULT 'pending',   -- pending, succeeded, failed
  error_message TEXT,              -- if failed
  created_at INTEGER NOT NULL,
  completed_at INTEGER            -- when callback was delivered
);
```

**Key Types**:
- **admin**: Full dashboard access (create/edit/delete agents, models, tools, secrets, collections)
- **client**: Scoped access to run agents only (restricted by agent_ids in scope_json)

***

## 4. API SPECIFICATION (Bun.serve Routes)

### 4.1 Models & Secrets
```
POST /api/models
{
  "name": "gpt-4.1-turbo",
  "provider": "openai",
  "type": "chat",
  "secret_id": "secret_openai_prod",
  "config": { "base_url": "https://api.openai.com/v1" }
} → { modelId }

POST /api/secrets
{
  "name": "openai_prod",
  "value": "sk-123...",  -- encrypted on server
  "description": "Production OpenAI key"
} → { secretId }

GET /api/models → list all models
DELETE /api/models/:id
GET /api/secrets → list (values masked)
DELETE /api/secrets/:id        → returns 409 + { models: [...] } if secret is in use
```

### 4.2 Collections (Knowledge Bases)
```
POST /api/collections
{
  "name": "support_docs",
  "embeddingModelId": "model_text-embedding-3-small"
} → { collectionId }

PATCH /api/collections/:id
{
  "name": "updated_name",
  "description": "updated description"
} → { collection }

POST /api/files (multipart)
form: file, collectionId → { fileId, status: "processing" }

DELETE /api/files/:id           → removes file + vectors + memory items
POST /api/files/:id/retry       → resets failed file to pending for re-ingestion

GET /api/collections → list with item counts
GET /api/collections/:id/documents → searchable list
DELETE /api/collections/:id
```

### 4.3 Agents
**Admin only: Create/update/delete agents. Clients can only run agents.**

```
# ADMIN ONLY (dashboard)
POST /api/agents (ADMIN KEY REQUIRED)
{
  "name": "support_assistant",
  "chat_model_id": "model_gpt-4.1-turbo",
  "knowledge_collection_id": "collection_support_docs",
  "callback_url": "https://my-app.example.com/webhooks/agent-complete"  -- optional async callback
} → { agentId }

PATCH /api/agents/:id (ADMIN KEY REQUIRED)
DELETE /api/agents/:id (ADMIN KEY REQUIRED)

# CLIENT OR ADMIN (via API key or unprotected in dev mode)
GET /api/agents → list visible to key scope
GET /api/agents/:id → detail + metrics

POST /api/agents/:id/chat (CLIENT KEY REQUIRED if --admin-key set)
{
  "messages": [
    { "role": "user", "content": "User asked about billing" }
  ]
} → { message, model, usage }

  "stream": true                    -- enable token streaming
} → stream of JSON chunks (TanStack AI protocol)

Note: `/api/agents/:id/chat` is **ephemeral** and supports **streaming**. It is intended
for UI debugging and quick interactions. Durable, logged runs use `/runs`.


POST /api/agents/:id/runs (CLIENT KEY REQUIRED if --admin-key set)
{
  "input": "User asked about billing issue",
  "callback_url": "https://my-app.example.com/webhooks/run-complete"  -- optional: override agent default
} → { runId, output }

GET /api/runs/:id → full timeline (CLIENT KEY REQUIRED if --admin-key set)
```

### 4.4 Tools (HTTP Webhooks + Internal)
**Tooling Model:** PocketAgents acts as a **secure API Gateway** for all agent tool calls.

```
POST /api/tools (ADMIN KEY REQUIRED)
{
  "name": "get_user",
  "description": "Fetch user by ID",
  "parameters": {
    "type": "object",
    "properties": { "userId": { "type": "number" } },
    "required": ["userId"]
  },
  "type": "http",
  "config": {
    "url": "https://api.example.com/users/{userId}",
    "method": "GET",
    "headers": { "Authorization": "${secrets.crm_key}" },
    "timeout_ms": 30000
  },
  "requires_approval": false
} → { toolId }

POST /api/agents/:id/tools (ADMIN KEY REQUIRED)
{ "toolId": "tool_123" }

GET /api/agents/:id/tools → attached tools
```

**Tool Execution Guarantee:**
Before executing any HTTP tool, the runtime performs **strict JSON Schema validation** of the LLM's arguments against `parameters_json`. If validation fails, a `schema-error` is returned to the agent immediately **without contacting the external URL**. This prevents wasted API calls and agent confusion. Validation is enforced at three call sites: the main tool execution path (`executeHttpTool`/`executeInternalTool`), the HITL resume path (`resumeRunAfterApproval`), and the tool playground (`POST /api/tools/:id/test`). The shared `validateToolArgs()` utility lives in `engine/utils/validation.ts`.

**API Gateway Security:**
All tool calls are proxied through PocketAgents. The backend injects required secrets (API keys) into headers before forwarding the request to the destination URL, ensuring the LLM never sees actual credentials. This enables a **Network Inspector** feature in the UI: see exact request/response headers and bodies for every tool call.

### 4.5 Tool Testing (Playground)
```
POST /api/tools/:id/test (ADMIN KEY REQUIRED)
{
  "parameters": { "userId": 42 }    -- matches tool's JSON Schema
} → { result, duration_ms, error?, request_headers?, response_headers? }

Note: Executes the tool in isolation and returns raw output. No agent context,
no run created. Includes request/response details for Network Inspector.
```

### 4.6 Collection Search (RAG Tester)
```
POST /api/collections/:id/search
{
  "query": "How does billing work?",
  "k": 5                            -- top-k results
} → { results: [{ content, score, metadata }] }

Note: Embeds the query using the collection's embedding model,
then performs JS-side cosine similarity over stored BLOB vectors.
Returned scores are cosine similarity (0.0–1.0).
```

### 4.7 Run Approvals (Human-in-the-Loop with Payload Editing)
```
GET /api/runs?status=awaiting_approval → runs needing human review

POST /api/runs/:id/approve (ADMIN KEY REQUIRED)
{
  "payload_json": { "userId": 123 }  -- optional: modified payload (fixes hallucinations)
} → { status: "running" }           -- resumes tool execution with edited payload

POST /api/runs/:id/reject (ADMIN KEY REQUIRED)
{
  "reason": "Too dangerous"        -- optional
} → { status: "failed" }
```

**Approval Queue Workflow:**
When a tool is marked `requires_approval`, the run pauses and displays the pending tool call to admins. The UI shows:
- Tool name + description
- **JSON payload editor** — admin can modify arguments (fix incorrect IDs, dates, etc.)
- Approve/Reject buttons + reason field
- Agent context (run input, prior steps, memory search results)

### 4.8 API Keys & Authentication (PocketBase-Style)

**Philosophy:** Strict by default (dev mode) → strict in prod (requires --admin-key)

```
# ADMIN KEY OPERATIONS (Dashboard CRUD)
POST /api/admin/keys (ADMIN KEY REQUIRED)
{
  "name": "dashboard_admin_2",
  "description": "Dashboard access for Jane"
} → { keyId, rawKey }              -- rawKey shown ONCE

POST /api/client-keys (ADMIN KEY REQUIRED)
{
  "name": "support_bot_external",
  "description": "External service running support agent",
  "scope": { "agent_ids": ["agent_123"] }  -- client can only call these agents
} → { keyId, rawKey }

GET /api/admin/keys → list (values masked) (ADMIN KEY REQUIRED)
DELETE /api/admin/keys/:id (ADMIN KEY REQUIRED)
GET /api/client-keys → list (ADMIN KEY REQUIRED)
DELETE /api/client-keys/:id (ADMIN KEY REQUIRED)

# AGENT RUN OPERATIONS (Client or Admin)
POST /api/agents/:id/runs (CLIENT KEY or ADMIN KEY REQUIRED if --admin-key set)
POST /api/agents/:id/chat (CLIENT KEY or ADMIN KEY REQUIRED if --admin-key set)
GET /api/runs/:id (CLIENT KEY or ADMIN KEY REQUIRED if --admin-key set)
```

**Route Protection Rules**:
```
Dev Mode (--admin-key not set):
  All routes → unprotected (testing only)

Production (--admin-key set):
  POST /api/agents, PATCH /api/agents/:id, DELETE /api/agents/:id
    → ADMIN KEY REQUIRED
  
  POST /api/secrets, DELETE /api/secrets/:id
  POST /api/models, DELETE /api/models/:id
  POST /api/tools, DELETE /api/tools/:id
  POST /api/collections, DELETE /api/collections/:id
    → ADMIN KEY REQUIRED (admin dashboard CRUD)
  
  GET /api/agents, GET /api/agents/:id
  POST /api/agents/:id/chat
  POST /api/agents/:id/runs
  GET /api/runs/:id
    → ADMIN KEY or CLIENT KEY (if key's agent scope allows it)
  
  /api/admin/* → ADMIN KEY REQUIRED
  /api/client-keys/* → ADMIN KEY REQUIRED
```

### 4.9 Integration Helpers & SDKs
**Goal**: "Feels like an SDK, runs like HTTP."

- **OpenAPI Spec**: `/api/openapi.json` auto-generated from route schemas.
- **Client Helpers**: Code generators in the UI provide copy-pasteable snippets for:
  - **TypeScript**: Typed `fetch` wrapper.
  - **Python**: `requests` wrapper.
  - **Go**: `http.Client` wrapper.


***

## 5. BUILT-IN TOOLS (v1 - Internal Only)

| Name | Description | Parameters | Implementation |
|------|-------------|------------|-----------------|
| `search_memory` | Search agent's knowledge collection by embedding | `{query, k?}` | JS-side cosine similarity; `collection_id` auto-bound from agent's linked collection. *Note: As of v2, this is secondary to Passive RAG.* |

| `list_collections` | List all memory collections | `{}` | Query `collections` table |
| `list_files` | List uploaded files in a collection | `{collectionId?}` | Query `files` table |
| `list_tools` | List tools attached to an agent | `{agentId?}` | Query `agent_tools` table |

**Note:** No local script execution. All external integrations use HTTP webhooks (Section 4.4).

***

## 6. UI SPECIFICATION (React SPA + shadcn/ui + TanStack Router)

### 6.1 Home Dashboard
```
Stats: agents (5), runs 24h (23), failures (2)
Recent runs: agent, status, duration, time
Quick links: Agents | Runs | Tools | Memory | Models
```

### 6.2 Models & Secrets
**Models list**: name, provider, type (chat/embedding), usage count  
**Secrets list**: name (masked), description, last used

### 6.3 Agents (List + Detail with Inline Chat) ✅
**List**: name, chat model, model provider badge, description, create drawer  
**Create drawer**: name, description, model, system prompt, temperature, max_tokens, **top_p**, **knowledge collection selector** ← *updated*  
**Detail** (HuggingFace-style tabs):
- **Chat** (default tab) — ephemeral inline conversation with **markdown rendering**, auto-scroll, empty response guard ← *updated*
- **Tools** — attach/detach tools, HITL badge, available tools grid; **auto-attached `search_memory`** (secondary); **Tool Health** metrics (success rate, avg latency)
- **Overview** — model card, configuration, system prompt, activity status, timestamps; **Versions** list (restore/clone); **Metrics** (success rate, avg tool calls)


### 6.4 Runs (List + Timeline) ✅ (UI built, executor pending)
**Monitoring page** serves as the runs hub:
- Summary cards: Total Runs, Awaiting Approval, Models, Secrets
- **Approval Queue**: highlighted amber card listing `awaiting_approval` runs
- Click any run → **RunDetailView** with tabs:
  - **Approval** (if awaiting) — pending tool call JSON, payload override editor, approve/reject buttons
  - **Timeline** — event list with type-specific icons, expandable JSON payloads
  - **Details** — input/output JSON side-by-side
- Polling: 5s for runs list, 3s for active run detail
- Delete runs with confirmation

**Note:** The durable run executor (`engine/runtime/executor.ts`) drives runs
end-to-end through the LLM↔tool calling loop with event logging, HITL pauses,
JSON Schema validation, configurable max iterations, and async callbacks.
Runs created via `POST /api/agents/:id/runs` fire `executeRun()` asynchronously.
The ephemeral `/chat` endpoint also works independently with tools.

### 6.5 Tools (List + Detail + Playground) ✅
**List**: name, type badge (http/internal), description, "Requires Approval" badge, delete  
**Detail** (two tabs):
- **Overview** — config JSON, parameters JSON, metadata, type/approval badges
- **Playground** — auto-generated form from JSON Schema, raw JSON editor mode, execute button
  - Response viewer: duration, raw JSON body
  - **Network Inspector**: request/response headers (secrets sanitized)
- **Health**: Success rate 24h, avg latency, error rate
- Works for http + internal tool types


### 6.6 Knowledge (Collections + Documents + RAG Tester) ✅
**Sidebar nav**: Agents → Knowledge → Tools → Monitoring → Settings  
**Collections grid**: name, embedding model badge, dimension badge, chunk count, create + delete  
**Collection detail** (two tabs):
- **Documents tab** — drag-and-drop upload zone, file list with ingestion status (pending/processing/completed/failed), chunk counts, **live polling** (3s), **delete file + retry failed** buttons ← *updated*
- **RAG Search Tester tab** — query input + top-k selector (3/5/10/20), result cards with similarity score badges (color-coded), **truncated content with expand toggle**, **metadata as key-value pairs** ← *updated*
- **Header actions** — Edit (name/description) + Delete with confirmation dialog ← *added*

Helps users validate retrieval quality *before* wiring to an agent.

> **Passive RAG (Automatic):** When an agent is linked to a knowledge connection,
> the runtime **automatically injects** top-k relevant chunks from the collection
> into the system prompt or context window *before* the first model call.
> `search_memory` remains available as a tool for "active" research, but the
> default is "attach doc → get smarter agent" without tool calling.
>
> **Streaming:** Chat uses TanStack AI's streaming protocol (`stream: true`) to
> render tokens, thinking phases, and tool calls in real-time.


### 6.7 Other Console Pages
- **Monitoring** ✅ — runs list, run detail (Approval/Timeline/Details tabs), HITL approval queue with payload editor, summary cards (runs, awaiting approval, models, secrets), LLM providers
- **Settings** ✅ — Secrets CRUD + Models CRUD with chat/embedding type support
- **Dashboard** ✅ — summary cards (8 metrics), quick links, recent runs with status badges
- **Tools** ✅ — full tool registry with create/delete, detail view, playground + Network Inspector
- **Empty states** — all pages use consistent primary-variant CTA buttons ← *standardized*

***

## 7. LOGGING STRATEGY

### 7.1 Primary: Events Table (Queryable Timeline)
```
events table captures:
- llm_call: {model, tokens, duration}
- tool_call: {tool_name, input, output, duration, error?}
- memory_search: {collection, query, results_count, top_scores}
- file_ingestion: {file_id, status, chunk_count, error?}
```

### 7.2 Secondary: JSONL Files
```
./data/logs/app.jsonl          # server startup, errors
./data/logs/runs/{run_id}.jsonl # per-run detailed trace
```

### 7.3 Retention
```
DELETE FROM events 
WHERE run_id NOT IN (SELECT id FROM runs WHERE updated_at > date('now', '-30 days'))
```

***

## 8. IMPLEMENTATION PLAN

The implementation plan, milestones, and current status are maintained in
[IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md).

***

## 9. CONFIGURATION

### 9.1 CLI Flags
```
# Development mode (all routes unprotected, testing only)
./agent-runtime serve \
  --data-dir ./data \
  --port 8080 \
  --log-level debug

# Production mode (admin key required for dashboard + key generation)
./agent-runtime serve \
  --data-dir ./data \
  --port 8080 \
  --encryption-key mysecret123 \
  --admin-key myadminkey123xyz \
  --log-level info
```

**Admin Key Behavior**:
- If `--admin-key` is NOT set: all routes are unprotected (dev mode only)
- If `--admin-key` IS set: dashboard CRUD + key generation require the admin key
  - Users must generate client API keys to access agent runs
  - See Section 4.8 for detailed route protection rules

### 9.2 Environment Variables
```
RUNTIME_ENCRYPTION_KEY=required
OPENAI_API_KEY=default
ANTHROPIC_API_KEY=optional
LOG_RETENTION_DAYS=30
MAX_CONCURRENT_RUNS=5
```

***

## 10. NON-GOALS (v1)

❌ **NOT building**:
- Local script execution (Bun.spawn sandboxing complexity)
- Visual agent builder
- Multi-node clustering
- External DB integrations
- Full MCP server (HTTP tools only)
- Complex RBAC (v1 has admin/client key split, not per-resource permissions)
- Workflow DSL


**v1 Focus**: "Run 1-10 serious agents reliably with memory/tools/logging + testability + human oversight"

***

## 11. SUCCESS METRICS

Success metrics and near-term goals are tracked in
[IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md).