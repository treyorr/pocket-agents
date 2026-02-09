# Implementation Plan & Milestones
## Pocket Agents — 2–3 Month Execution Plan

This document tracks **execution goals**, **milestones**, and **current status**. It is the single place for TODOs and sequencing.

---

## Current Status (as of Feb 8, 2026)

**Foundation complete:**
- [x] Bun.serve() runtime with fullstack dev server + SPA fallback
- [x] SQLite + WAL + basic migrations (models, secrets, agents, events)
- [x] Config system (CLI → runtime config, --admin-key for prod mode)
- [x] Secrets encryption (AES-256)
- [x] Structured logging + JSONL file output
- [x] Health checks (/health, /ready, /api/info)
- [x] Graceful shutdown + WAL checkpoint
- [x] React SPA bootstrapped + TanStack Router
- [x] Models + Secrets CRUD endpoints (admin-only creation in prod)
- [x] Agents CRUD endpoints (admin-only creation in prod)
- [x] Ephemeral chat endpoint (/api/agents/:id/chat)

**Auth complete:**
- [x] PocketBase-style authentication (admin key + client key scoping)
- [x] api_keys table + SHA-256 hashed key storage
- [x] Admin bootstrap key (--admin-key CLI flag)
- [x] Admin/client key CRUD (POST/GET/DELETE /api/admin/keys)
- [x] Auth middleware (requireAdmin, requireAgentAccess guards)
- [x] Route protection (mutating routes admin-only, chat agent-scoped)

**Collections + Memory complete:**
- [x] @libsql/client (local file mode) — replaced bun:sqlite + sqlite-vec
- [x] Async DB API (`db.execute()`, `db.batch()`, `db.transaction()`)
- [x] JS-side cosine similarity for vector search (BLOB-stored embeddings)
- [x] collections, memory_items, files, memory_vectors tables
- [x] CollectionService (CRUD + batch insert + vector search)
- [x] Embedding client (OpenAI-compatible, Google, Ollama)
- [x] Ingestion pipeline (text chunking → embed → store in batches)
- [x] Collections CRUD API + file upload + document listing + search endpoint

**UI (Milestone 2) complete:**
- [x] Knowledge page (merged Memory + Knowledge stubs into single page)
- [x] Collections UI (grid, create dialog, delete, embedding model picker)
- [x] Collection detail (drag-and-drop file upload, document list, ingestion status)
- [x] RAG Search Tester UI (query input, top-k selector, similarity score badges)
- [x] Chat merged into Agent Detail page (HuggingFace-style tabs: Chat | Overview)
- [x] Sidebar simplified: Agents → Knowledge → Tools → Monitoring → Settings
- [x] TanStack Query hooks for collections (list, get, create, delete, documents, search, upload)

**Next up (Milestone 3):**
- [ ] Tool registry + HTTP proxy execution
- [ ] Runs (durable run tracking + event timeline)
- [ ] Human-in-the-Loop approval workflow

---

## Milestone 1 — Foundation (1–2 weeks)
**Goal:** Single binary server with core API + console scaffold + dev mode.

- [x] Bun.serve() with typed route handlers (no Elysia)
- [x] Bun's fullstack dev server (auto-reload + HMR)
- [x] SQLite + WAL + migration system
- [x] Config system (CLI flags → config.json)
- [x] Secrets encryption (AES-256)
- [x] Structured logging (events table + JSONL)
- [x] Health checks (/health, /ready)
- [x] Graceful shutdown + WAL checkpoint
- [x] React SPA + TanStack Router
- [x] bun build --compile → working executable with embedded UI
- [x] Models/Secrets APIs (admin-only in prod mode)
- [x] Agents CRUD APIs (admin-only creation in prod mode)
- [x] Dev mode flag (--admin-key optional, all routes open if omitted)

---

## Milestone 2 — Agents + Memory + RAG Tester (2–3 weeks)
**Goal:** Durable agents + collections + embeddings + **verifiable retrieval quality**.

- [x] collections, memory_items, files tables + FKs + ON DELETE CASCADE
- [x] @libsql/client integration + memory_vectors table (BLOB embeddings, JS cosine similarity)
- [x] Embedding client (model-aware: OpenAI, Google, Ollama)
- [x] POST /api/collections → creates with embedding model + auto-detected dimensions
- [x] GET /api/collections, GET /api/collections/:id, DELETE /api/collections/:id
- [x] POST /api/files (multipart) → ingestion pipeline (chunk → embed → store)
- [x] GET /api/collections/:id/documents → files + memory items
- [x] POST /api/collections/:id/search → RAG search endpoint (vector similarity)
- [x] Agent detail tabs: Chat (ephemeral, inline) + Overview (model, config, system prompt)
- [x] Collections UI (grid + create dialog + drag-and-drop upload + detail view)
- [x] **RAG Search Tester UI** — query input → top-k results with similarity scores ✅
- [x] Embedding model selector in collection creation (filters models by type=embedding)

**Key validation:** Before wiring collections to agents, users can test
retrieval quality in isolation. If search is bad, the agent will be bad.

---

## Milestone 3 — Runs + Tools + HITL (2–3 weeks)
**Goal:** Durable runs + HTTP tool execution + **testable tools** + **human oversight with payload editing**.

### Tool Registry & Proxy Gateway
- [ ] runs table + run state machine (including `awaiting_approval` status)
- [ ] Tool registry (tools, agent_tools) with `type` = http | internal only
- [ ] **JSON Schema validation** before HTTP execution (fail fast, no external calls)
- [ ] HTTP tool executor (fetch + secrets injection + timeout handling)
- [ ] POST /api/tools/:id/test → **Tool Playground** (execute in isolation)
- [ ] Tool Playground UI — auto-generated form from JSON Schema, raw response viewer
- [ ] **Network Inspector UI** — request/response headers + body for each tool call
- [ ] Built-in internal tools (search_memory, list_files, list_tools, list_collections)

### Human-in-the-Loop (HITL) with Payload Editing
- [ ] `requires_approval` flag on tools table
- [ ] Run pause logic: detect flag → set status `awaiting_approval` → serialize pending call
- [ ] POST /api/runs/:id/approve (with optional `payload_json` override)
- [ ] POST /api/runs/:id/reject endpoints
- [ ] **Approval Queue UI with JSON editor** — admin can fix agent hallucinations before execution
- [ ] Context display: run input, prior steps, memory results, tool name + args

### Observability
- [ ] Run timeline events (LLM call, tool call, memory search, approval events)
- [ ] Runs list + timeline UI (with HITL states in timeline)
- [ ] Agent detail: attach/detach tools + "Requires Approval" toggle

---

## Milestone 4 — Security + Production Polish (1–2 weeks)
**Goal:** Admin-only agent creation (PocketBase-style) + API key scoping + async callbacks.

### Authentication Architecture (PocketBase Model) ✅
**Philosophy:** Admins manage system; clients run agents.

- [x] Admin key → full dashboard access (create/edit/delete agents, models, tools, secrets)
- [x] Admin key → create/revoke API keys (admin or client scoped)
- [x] Client key (scoped) → run agents only (specific agent_ids)
- [x] Dev mode (no --admin-key) → all routes unprotected (testing only)
- [x] Prod mode (--admin-key set) → strict authentication + key scoping

### Implementation Steps
- [x] api_keys table migration (run_callbacks deferred to async callbacks step)
- [x] POST /api/admin/keys → generate admin/client key (raw key shown once)
- [x] GET /api/admin/keys → list keys, GET /api/admin/keys/:id → single key
- [x] DELETE /api/admin/keys/:id → revoke key (soft delete)
- [x] Bun.serve middleware: extract + validate key from Authorization header
- [x] Apply key checks to protected routes (POST /api/agents, /api/admin/*)
- [x] Client key enforcement: requireAgentAccess for /api/agents/:id/chat
- [ ] Settings UI: API key management (list, create, revoke, copy-on-create)

### Async Callbacks ("Fire-and-Forget" Integration)
- [ ] `callback_url` field on agents + runs (optional)
- [ ] When run completes (success/failure), POST result to callback_url
- [ ] Retry logic: exponential backoff, max 3 retries
- [ ] run_callbacks table tracks delivery status + errors
- [ ] POST body: { run_id, output, status, events?: [...] }

### Production Hardening
- [ ] Rate limiting (per-key), input validation, error boundaries
- [ ] Multi-platform builds (Linux/macOS/Windows)
- [ ] README + quickstart + demo + auth examples
- [ ] Performance testing (1k runs, 10k vectors)
- [ ] Basic metrics dashboard on home page

---

## Success Metrics

**Technical**
- Single binary < 100MB
- Startup < 2s
- 1000 runs/day, no data loss
- Vector search < 100ms on 10k items

**User**
- Technical founder builds a copilot in 1 day
- Backend engineer deletes custom stack
- 10 GitHub stars + actionable feedback

---

## Near-Term Next Steps

### Recommended Development Order
The order below prioritizes **security + testability**: verify auth works,
then build operations on top of authenticated foundation.

1. ~~**PocketBase-style auth** — admin key, client key generation, route protection~~ ✅
2. ~~**Collections + memory schema** — tables, FKs, sqlite-vec setup~~ ✅
3. ~~**Ingestion pipeline** — chunk → embed → store (Bun.file + embedding client)~~ ✅
4. ~~**RAG Search Tester** — `/api/collections/:id/search` + UI~~ ✅
5. **Tool registry + HTTP proxy** — tools table + JSON Schema validation + Network Inspector ← **NEXT**
6. **Tool Playground** — `/api/tools/:id/test` + auto-form UI
7. **Runs table + state machine** — including `awaiting_approval` status from day one
8. **HITL with payload editor** — `requires_approval` flag → pause → admin edits JSON → approve/reject
9. **Async callbacks** — `callback_url` support for fire-and-forget integration
10. **Wire chat/runs to tools + memory** — full agent loop with observability

### Why This Order
- **Auth first:** Build all subsequent features on top of authenticated foundation (admin/client separation).
- **RAG before chat:** If retrieval is bad, the agent will be bad. Test search first.
- **JSON Schema validation before tools:** Validate arguments before hitting external URLs (fail fast).
- **Tool playground before runs:** Verify webhook logic in isolation before agents call tools.
- **HITL + payload editor:** Allows admins to fix agent hallucinations in real-time (safety first).
- **Async callbacks last:** Integration layer once core agent execution is solid.
