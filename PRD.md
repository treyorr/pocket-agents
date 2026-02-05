# Agent Runtime PRD & Implementation Plan
## "PocketBase for AI Agents" - Single Binary Production Runtime

**Status**: Ready to Build v1  
**Author**: Collaborative Design (Perplexity + You)  
**Date**: February 5, 2026  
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
API: Bun.serve() routes (native HTTP, zero dependencies)
DB: bun:sqlite + sqlite-vec (embedded vectors)
UI: React SPA (HTML import, bundled by Bun's fullstack compiler)
Tool Execution: HTTP fetch() + internal TS functions + MCP (v1.1)
Packaging: Bun executable bundler — HTML imports auto-embed all assets
```

**Key Constraint**: Everything bundles into one executable. No external services for v1.
**UI Constraint**: shadcn/ui for component library. React client-side routing only (no SSR).

***

## 3. DATABASE SCHEMA (Updated with Models + Secrets)

### 3.1 Models Table (Centralized LLM Management)
```sql
models (
  id TEXT PRIMARY KEY,
  name TEXT UNIQUE NOT NULL,        -- "gpt-4.1-turbo", "text-embedding-3-small"
  provider TEXT NOT NULL,           -- "openai", "anthropic", "voyage", "ollama"
  type TEXT NOT NULL,               -- "chat", "embedding"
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
  memory_collection_id TEXT NOT NULL REFERENCES collections(id),
  config_json TEXT,               -- temperature, max_tokens, system_prompt
  created_at INTEGER NOT NULL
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
  status TEXT NOT NULL,           -- pending, running, waiting, completed, failed
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Events (append-only timeline)
events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id TEXT NOT NULL REFERENCES runs(id),
  type TEXT NOT NULL,             -- "llm_call", "tool_call", "memory_search"
  level TEXT DEFAULT 'info',
  payload_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- Tools
tools (
  id TEXT PRIMARY KEY,
  name TEXT UNIQUE NOT NULL,
  description TEXT NOT NULL,
  parameters_json TEXT NOT NULL,  -- JSON Schema (OpenAI function calling)
  type TEXT NOT NULL,             -- "http", "internal", "mcp"
  config_json TEXT NOT NULL,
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

-- Vectors (sqlite-vec)
memory_vectors USING vec0(embedding float[1536]);
```

***

## 4. API SPECIFICATION (Bun.serve Routes)

### 4.1 Models & Secrets
```
POST /api/models
{
  "name": "gpt-4.1-turbo",
  "provider": "openai",
  "type": "chat"
} → { modelId }

POST /api/secrets
{
  "name": "openai_prod",
  "value": "sk-123...",  -- encrypted on server
  "description": "Production OpenAI key"
} → { secretId }

GET /api/models → list all models
GET /api/secrets → list (values masked)
```

### 4.2 Collections (Knowledge Bases)
```
POST /api/collections
{
  "name": "support_docs",
  "embeddingModelId": "model_text-embedding-3-small"
} → { collectionId }

POST /api/files (multipart)
form: file, collectionId → { fileId, status: "processing" }

GET /api/collections → list with item counts
GET /api/collections/:id/documents → searchable list
```

### 4.3 Agents
```
POST /api/agents
{
  "name": "support_assistant",
  "chatModelId": "model_gpt-4.1-turbo",
  "memoryCollectionId": "collection_support_docs"
} → { agentId }

POST /api/agents/:id/runs
{
  "input": "User asked about billing issue"
} → { runId, output }

GET /api/agents → paginated list
GET /api/agents/:id → detail + metrics
GET /api/runs/:id → full timeline
```

### 4.4 Tools
```
POST /api/tools
{
  "name": "get_user",
  "description": "Fetch user by ID",
  "parameters": {
    "type": "object",
    "properties": { "userId": { "type": "number" } }
  },
  "type": "http",
  "config": {
    "url": "https://api.example.com/users/{userId}",
    "method": "GET",
    "headers": { "Authorization": "${secrets.crm_key}" }
  }
}

POST /api/agents/:id/tools { "toolId": "tool_123" }
GET /api/agents/:id/tools → attached tools
```

***

## 5. BUILT-IN TOOLS (v1 - Internal)

| Name | Description | Parameters | Implementation |
|------|-------------|------------|---------------|
| `search_memory` | Search collection | `{collectionId, query, k}` | `memory_vectors MATCH` |
| `list_collections` | List memory collections | `{}` | Query `collections` |
| `list_files` | List uploaded files | `{collectionId?}` | Query `files` |
| `http_request` | Generic HTTP | `{method, url, body?, headers?}` | `fetch()` + secrets |
| `list_tools` | List agent tools | `{agentId?}` | Query `agent_tools` |

***

## 6. UI SPECIFICATION (5 Pages - React SPA + shadcn/ui)

### 6.1 Home Dashboard
```
Stats: agents (5), runs 24h (23), failures (2)
Recent runs: agent, status, duration, time
Quick links: Agents | Runs | Tools | Memory | Models
```

### 6.2 Models & Secrets
**Models list**: name, provider, type (chat/embedding), usage count  
**Secrets list**: name (masked), description, last used

### 6.3 Agents (List + Detail)
**List**: name, chat model, memory collection, runs 24h, error rate  
**Detail tabs**:
- Overview (models, config, metrics)
- Recent runs → timeline
- Tools (attach/detach)
- Memory collection used

### 6.4 Runs (List + Timeline)
**Filters**: agent, status, date  
**Timeline** (vertical events):
```
[12:01] Input: "User billing question"
[12:01] LLM: claude-3.5-sonnet (2.3s)
[12:01] Tool: get_user({userId:123}) → ✅ 78ms
[12:02] Memory: support_docs → 3 docs (42ms)
[12:02] Output: "Here's the billing info..."
```

### 6.5 Tools (List + Detail)
**List**: name, type, error rate, usage  
**Detail**: schema viewer, recent calls, config editor

### 6.6 Memory (Collections + Documents)
**Collections**: name, embedding model, item count, agents using  
**Collection detail**: upload zone, document search, ingestion jobs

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

## 8. IMPLEMENTATION PLAN (4 Milestones, 8-12 Weeks)

### Milestone 1: Foundation (1-2 weeks)
```
[x] Bun.serve() with typed route handlers (zero dependencies)
[x] SQLite + WAL + migration system (models, secrets tables first)
[x] Config system (CLI flags → config.json)
[x] Secrets encryption (AES-256 with RUNTIME_ENCRYPTION_KEY / auto-generated)
[x] Structured logging (events table + JSONL)
[x] Health checks (/health, /ready)
[x] Graceful shutdown + WAL checkpoint
[x] React SPA with HTML import (Bun fullstack dev server + HMR)
[x] bun build --compile → working executable with embedded UI
[x] POST /api/models, POST /api/secrets working
```

### Milestone 2: Agents + Memory (2-3 weeks)
```
[ ] agents, collections, memory_items tables + FKs
[ ] sqlite-vec integration + memory_vectors table
[ ] Embedding client (model-aware)
[ ] POST /api/collections → creates with embedding model
[ ] POST /api/agents → chat model + collection reference
[ ] POST /api/agents/:id/runs → basic LLM call → events logged
[ ] Models/Secrets UI pages
[ ] Collections UI (list + basic upload)
```

### Milestone 3: Tools + File Ingestion (2-3 weeks)
```
[ ] tools, agent_tools tables
[ ] HTTP tool executor (fetch + secrets injection)
[ ] 5 built-in internal tools
[ ] File ingestion pipeline (chunk → embed → store)
[ ] Tool attachment UI + agent detail page
[ ] Runs list + timeline UI (renders events)
[ ] Tool calls in agent run loop → full event logging
```

### Milestone 4: Production Polish (1-2 weeks)
```
[ ] All 6 UI pages complete (Home, Models, Agents, Runs, Tools, Memory)
[ ] shadcn/ui component library integration
[ ] Rate limiting, input validation, error boundaries
[ ] Multi-platform builds (Linux/macOS/Windows)
[ ] README, quickstart, demo video
[ ] Performance testing (1k runs, 10k vectors)
[ ] Basic metrics dashboard on home page
```

***

## 9. CONFIGURATION

### 9.1 CLI Flags
```
./agent-runtime serve \
  --data-dir ./data \
  --port 8080 \
  --encryption-key mysecret123 \
  --log-level info
```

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
- Visual agent builder
- Multi-node clustering
- External DB integrations
- Full MCP server (HTTP tools only)
- Complex auth/RBAC
- Streaming responses
- Workflow DSL

**v1 Focus**: "Run 1-10 serious agents reliably with memory/tools/logging"

***

## 11. SUCCESS METRICS

**Technical**:
- Single binary < 100MB
- Startup < 2s
- 1000 runs/day, no data loss
- Vector search < 100ms on 10k items

**User**:
- Technical founder builds copilot in 1 day
- Backend engineer deletes custom stack
- 10 GitHub stars + feedback

***

## 12. NEXT STEPS (Today)

1. **Create repo**: `mkdir agent-runtime && cd agent-runtime && bun init -y`
2. **Elysia hello world**: Basic server + `/health` endpoint
3. **SQLite + migrations**: `models`, `secrets` tables
4. **Config system**: Parse CLI flags → config.json
5. **bun build --compile**: Verify executable works
6. **Commit**: "Milestone 1: Foundation - executable runs"

**YOU ARE READY**. This PRD is complete, buildable, and scoped for 2-3 months solo. Every table, API, UI page, and milestone is specified. Start coding Milestone 1 today.