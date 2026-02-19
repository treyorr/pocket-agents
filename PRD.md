# PocketAgents PRD
## Single-Binary Infrastructure Runtime for Vercel AI SDK

**Identity**: "PocketBase for Vercel AI SDK apps"

---

## 1. OVERVIEW

A single-binary, bun:sqlite-backed infrastructure runtime that gives Vercel AI SDK apps production-ready agents, tools, RAG, monitoring, and auth — no external services required.

PocketAgents is **not** an AI framework. Vercel AI SDK provides `streamText()`, `useChat()`, streaming, and tool execution. PocketAgents provides everything else: database, provider key vault, tool gateway, knowledge base, monitoring timeline, admin console, and auth.

**Target user**: Backend/product engineers building AI features with Vercel AI SDK.

```ts
// Connect from any Vercel AI SDK app
const { messages, sendMessage } = useChat({
  transport: new DefaultChatTransport({
    api: "http://localhost:4631/api/agents/MY_AGENT/chat",
    headers: { Authorization: "Bearer pk_client_xxx" }
  })
});
```

---

## 2. TECH STACK

| Layer | Technology |
|---|---|
| Runtime | Bun + TypeScript (`bun build --compile` → single binary) |
| Server | `Bun.serve()` with fullstack dev server (HMR in dev) |
| Database | `bun:sqlite` — sync API, WAL mode, single-binary compatible |
| Vector Search | JS-side cosine similarity over `Float32Array` BLOBs |
| AI Runtime | Vercel AI SDK — `streamText()`, `toUIMessageStreamResponse()` |
| Document Ingestion | Pure-JS pipeline: `unpdf` (PDF — serverless PDF.js bundle), `mammoth` (DOCX→HTML), `Bun.file()` (txt/md/csv/json/html) + custom char-based chunker |
| UI | React SPA + TanStack Router + TanStack Query + Ant Design |

**Key constraints**: single binary, `Bun.serve()` only, `bun:sqlite` only, no external services.

---

## 3. ARCHITECTURE

### Chat Pipeline

Every chat request follows three steps:

```
resolveAgent(id) → { model, tools, systemPrompts, ragContext }
streamText({ model, messages, tools }) → AI SDK Result
result.toUIMessageStreamResponse() → Response
```

### System Diagram

```mermaid
flowchart TD
  A["Admin Console\nTanStack Query + Ant Design"] --> C["Bun.serve HTTP Layer"]
  B["External AI SDK Clients\nuseChat + auth header"] --> C

  C --> D["Chat Stream\nPOST /api/agents/:id/chat"]
  C --> E["Async Runs\nPOST /api/agents/:id/runs"]
  C --> F["JSON REST\n/agents /models /tools /collections /runs /admin/api-keys"]

  D & E --> G["resolveAgent + streamText Pipeline"]
  G --> H["bun:sqlite — agents, models, provider_keys, tools\ncollections, memory_items, memory_vectors, files\nruns, events, run_callbacks, api_keys, conversations"]
```

### RAG / Document Ingestion Pipeline

All ingestion runs in-process — no worker queue, no native bindings, compiles cleanly into the single binary.

```
Upload (POST /api/files)
  └─ extractText()
       ├─ .pdf          → unpdf extractText() — serverless PDF.js bundle, no DOM globals needed
       ├─ .docx         → mammoth convertToHtml() → strip tags
       ├─ .html         → Bun.file().text() → strip tags
       ├─ .json         → Bun.file().text() → JSON.stringify(parse, null, 2)
       └─ txt/md/csv    → Bun.file().text()
  └─ chunkText()        Character-based chunks with overlap, soft-split on \n\n boundaries
  └─ embed()            Batch embed via configured embedding model
  └─ insertMemoryItemsBatch()  Store chunks + Float32Array vectors in bun:sqlite
```

Supported formats: **PDF, DOCX, TXT, MD, CSV, JSON, HTML**

### CLI

```
pocket-agents serve
  --port <n>            Port (default: 4631)
  --data-dir <path>     Data directory (default: ./pa_data)
  --admin-key <key>     Bootstrap or add an admin key
  --log-level <level>   debug | info | warn | error (default: info)

pocket-agents keys show  # Print active key prefixes
```

---

## 4. DATABASE SCHEMA

> **Source of truth**: [`engine/db/index.ts`](engine/db/index.ts). This section documents intent and design decisions only.

| Table | Purpose |
|---|---|
| `provider_keys` | Encrypted API keys for external LLM/tool providers |
| `models` | Chat & embedding models, linked to a provider key |
| `agents` | Agent config: model, system prompt, knowledge collection, tool links |
| `collections` | RAG knowledge bases with embedding model + dimension metadata |
| `memory_items` | Chunked text content + embedding BLOB per collection |
| `files` | Uploaded source files; tracks ingestion status |
| `tools` | HTTP and internal tool definitions with JSON Schema parameters |
| `agent_tools` | M:N join between agents and tools |
| `runs` | Durable agent runs with status lifecycle |
| `events` | Raw run event log (Vercel AI SDK events serialized as JSON) |
| `run_callbacks` | Webhook delivery queue for async run notifications |
| `api_keys` | Admin/client API keys (hashed), with scope + agent restrictions |
| `conversations` | Persisted multi-turn chat message history per agent |

**Design notes**:
- All queries are synchronous (bun:sqlite sync API, compiles to single binary)
- `PRAGMA journal_mode = WAL` and `PRAGMA foreign_keys = ON` enabled at startup
- Complex fields stored as `*_json TEXT`, parsed at the service layer
- No migration system — `CREATE TABLE IF NOT EXISTS` only; schema changes need a fresh data dir

---

## 5. API

> **Source of truth**: [`engine/server/routes.ts`](engine/server/routes.ts). All routes require `Authorization: Bearer <key>`.

### Streaming Chat
```
POST /api/agents/:id/chat       AI SDK UI Message Stream (ephemeral, logged as run)
POST /api/agents/:id/runs       Async durable run — returns RunRow, stream optional
```

### REST Endpoints
```
GET|POST         /api/models
DELETE           /api/models/:id

GET|POST         /api/provider-keys
DELETE           /api/provider-keys/:id

GET|POST         /api/agents
GET|PATCH|DELETE /api/agents/:id
GET|POST         /api/agents/:id/tools
DELETE           /api/agents/:id/tools/:toolId
GET              /api/agents/:id/runs

GET|POST         /api/collections
GET|PATCH|DELETE /api/collections/:id
GET              /api/collections/:id/documents
POST             /api/collections/:id/search

POST             /api/files
DELETE           /api/files/:id
POST             /api/files/:id/retry

GET|POST         /api/tools
GET|PATCH|DELETE /api/tools/:id
POST             /api/tools/:id/test

GET              /api/runs
GET|DELETE       /api/runs/:id
GET              /api/runs/:id/events
POST             /api/runs/:id/approve
POST             /api/runs/:id/reject

GET              /api/events
GET              /api/stats
GET              /api/info

GET|POST         /api/admin/api-keys
GET|DELETE       /api/admin/api-keys/:id
```

### Tool Execution
- **HTTP tools**: user-created, proxy with URL interpolation + provider key injection + JSON Schema validation
- **Internal tools**: `search_memory`, `list_tools`, `list_collections` — runtime-provided, cannot be deleted
- Tool approval (HITL): streaming chat uses AI SDK native flow (`addToolResult`); async runs use `POST /api/runs/:id/approve|reject`

---

## 6. AUTH

- **Bootstrap**: Random admin key generated on first run and printed to stdout
- **Recovery**: `pocket-agents keys show` to see key prefixes, or `--admin-key <new>` to add one
- **Admin key**: full access to all endpoints
- **Client key**: scoped to specific `agent_ids` — chat and runs only
- Provider key values are AES-256 encrypted at rest, decrypted only during tool/embed calls

---

## 7. NON-GOALS

- Visual agent builder or workflow DSL
- Multi-node clustering or external database integrations
- Complex RBAC (admin/client split is sufficient)
- Local script execution (HTTP tools only)
- Reimplementing anything Vercel AI SDK already provides
