# Implementation Plan & Milestones
## Pocket Agents — 2–3 Month Execution Plan

This document tracks **execution goals**, **milestones**, and **current status**. It is the single place for TODOs and sequencing.

---

## Current Status (updated Feb 9, 2026 — all core features complete)

**Foundation complete (Milestone 1):**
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

**Auth complete (Milestone 4 — pulled forward):**
- [x] PocketBase-style authentication (admin key + client key scoping)
- [x] api_keys table + SHA-256 hashed key storage
- [x] Admin bootstrap key (--admin-key CLI flag)
- [x] Admin/client key CRUD (POST/GET/DELETE /api/admin/keys)
- [x] Auth middleware (requireAdmin, requireAgentAccess guards)
- [x] Route protection (mutating routes admin-only, chat agent-scoped)

**Collections + Memory complete (Milestone 2):**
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

**Milestone 3 — Tool Registry + Runs + HITL (mostly complete):**
- [x] tools + agent_tools tables DDL
- [x] ToolService (CRUD, attach/detach, test/playground with Network Inspector)
- [x] Tool routes (CRUD, attach/detach, POST /api/tools/:id/test)
- [x] TanStack AI tool bridge (engine/runtime/tools.ts — DB ToolRow → toolDefinition().server())
- [x] HTTP tool executor (fetch + URL interpolation + secrets injection + timeout)
- [x] Built-in internal tools (search_memory, list_tools, list_collections)
- [x] Tools wired into ephemeral chat endpoint (buildAgentTools → chat())
- [x] runs + run_callbacks tables DDL
- [x] RunService (create, list, getById, updateStatus, delete) + EventService (log, listForRun)
- [x] Runs API routes (CRUD + HITL approve/reject with payload override)
- [x] Tools UI: page, create dialog, tool card, tool detail view + playground + Network Inspector
- [x] Agent Detail: Tools tab (attach/detach tools, HITL badge)
- [x] Monitoring UI: runs list, run detail, event timeline, HITL approval queue with payload editor
- [x] TanStack Query hooks for tools (8 hooks) and runs (7 hooks)

**Milestone 3 gaps (completed Feb 9, 2026):**
- [x] **Durable Run Executor** — `engine/runtime/executor.ts` — LLM↔tool calling loop with event logging, HITL pauses, error handling
- [x] **JSON Schema validation** — `validateToolArgs()` validates required fields + type checking before HTTP execution
- [x] **HITL resume logic** — `resumeRunAfterApproval()` picks up pending tool call, executes it, re-enters LLM loop

**Milestone 4 — Executor + Callbacks + Polish (completed Feb 9, 2026):**
- [x] Durable run executor wired into routes (POST runs → executeRun, POST approve → resumeRunAfterApproval)
- [x] Async callbacks (fireCallbackIfNeeded with exponential backoff, run_callbacks table)
- [x] Dashboard page (8 summary cards, quick links, recent runs with status badges)
- [x] Agent edit functionality (EditAgentDialog — name, description, model, collection, system prompt, temperature/max_tokens/top_p)
- [x] Settings UI: Auth Keys tab (create admin/client keys, agent scope selection, revoke, copy-on-create)
- [x] Runtime tested: end-to-end run execution verified with Gemini 2.5 Flash (pending → running → completed, event timeline logged)

**Next up (Milestone 4 — remaining):**
- [x] Durable run executor (`engine/runtime/executor.ts` — executeRun + resumeRunAfterApproval)
- [x] Async callbacks (run_callbacks table + fireCallbackIfNeeded with exponential backoff)
- [x] Settings UI: API key management (AuthKeysTab — create, list, revoke, copy-on-create)
- [x] Dashboard page (summary cards, quick links, recent runs)
- [x] Agent edit functionality (EditAgentDialog — name, description, model, collection, system prompt, params)
- [ ] Production hardening (rate limiting, README, multi-platform builds)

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
- [x] tools + agent_tools tables DDL (type CHECK http|internal, requires_approval, CASCADE deletes)
- [x] ToolService CRUD (create, list, getById, delete, attach/detach, listForAgent, test)
- [x] Tool routes (POST/GET/DELETE /api/tools, POST /api/tools/:id/test, /api/agents/:id/tools)
- [x] TanStack AI tool bridge (engine/runtime/tools.ts — toolDefinition().server() with JSON Schema)
- [x] HTTP tool executor (fetch + URL interpolation + secrets injection + timeout handling)
- [x] POST /api/tools/:id/test → **Tool Playground** (execute in isolation with Network Inspector)
- [x] Tool Playground UI — auto-generated form from JSON Schema, raw JSON mode, response viewer
- [x] **Network Inspector UI** — request/response headers + body displayed per tool call
- [x] Built-in internal tools (search_memory, list_tools, list_collections)
- [x] **JSON Schema validation** before HTTP execution (fail fast, no external calls on bad args) — `validateToolArgs()` in executor.ts

### Runs + State Machine
- [x] runs + run_callbacks tables DDL (full state machine: pending→running→awaiting_approval→completed/failed)
- [x] RunService (create, getById, list, listForAgent, updateStatus, delete)
- [x] EventService (log, listForRun, listRecent)
- [x] Runs API routes (GET/POST/DELETE /api/runs, GET /api/runs/:id/events, /api/agents/:id/runs)
- [x] **Durable Run Executor** — `engine/runtime/executor.ts` — `executeRun(runId)` manages LLM↔tool loop, logs events, handles HITL pauses
  - Wired into POST /api/agents/:id/runs (fires executeRun async after creating run)
  - Wired into POST /api/runs/:id/approve (fires resumeRunAfterApproval async)
  - Max 20 iterations, exponential backoff on callbacks, full event timeline

### Human-in-the-Loop (HITL) with Payload Editing
- [x] `requires_approval` flag on tools table
- [x] POST /api/runs/:id/approve (with optional `payload_json` override — admin can fix hallucinations)
- [x] POST /api/runs/:id/reject endpoints (with optional reason)
- [x] **Approval Queue UI with JSON editor** — pending tool call display, payload override textarea
- [x] Context display: run input, prior steps, tool name + args
- [x] **Run pause logic** — executor detects ApprovalRequiredError → sets status `awaiting_approval` → serializes pending call to `pending_tool_call_json`
- [x] **HITL resume** — `resumeRunAfterApproval()` reads pending call, executes tool, re-enters LLM loop with (optionally modified) payload

### Observability
- [x] Event types defined (llm_call, tool_call, tool_result, memory_search, approval_*, run_*)
- [x] Runs list + timeline UI (with HITL states in timeline)
- [x] Agent detail: attach/detach tools + "Requires Approval" badge
- [x] Monitoring page: summary cards, approval queue, run detail with tabs (Approval/Timeline/Details)
- [x] Events emitted by run executor: run_started, llm_call (pre+post), tool_call, tool_result, approval_requested, run_completed, run_failed

---

## Milestone 4 — Run Executor + Callbacks + Polish (1–2 weeks)
**Goal:** Durable run execution loop + async callbacks + dashboard + production readiness.

### Durable Run Executor (Critical Path)
The **single most important remaining piece** — without it, runs are just database records.

- [x] `engine/runtime/executor.ts` — `executeRun(runId)` function ✅
  - Loads run from DB, resolves agent + model + tools
  - Enters LLM↔tool calling loop (reuses `runAgentChat` + `buildAgentTools`)
  - Logs events at each step (run_started, llm_call, tool_call, tool_result, run_completed/failed)
  - Detects `requires_approval` tools → pauses run via ApprovalRequiredError
  - On approve: `resumeRunAfterApproval()` continues with (optionally modified) payload
  - On reject: mark run failed with reason (via existing route)
  - Updates run status at each transition (pending→running→completed/failed)
  - Error handling: catches LLM/tool failures → marks run failed + logs error event
- [x] Wire POST /api/agents/:id/runs to trigger `executeRun()` after creating the run
- [x] Wire POST /api/runs/:id/approve to resume execution after approval
- [x] JSON Schema validation of tool call args before HTTP execution (`validateToolArgs()`)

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
- [x] Settings UI: API key management (AuthKeysTab — list, create admin/client keys, revoke, copy-on-create, agent scope selector)

### Async Callbacks ("Fire-and-Forget" Integration) ✅
- [x] run_callbacks table DDL (in DB schema)
- [x] `callback_url` on run creation → stored in run_callbacks table
- [x] When run completes (success/failure), `fireCallbackIfNeeded()` POSTs result to callback_url
- [x] Retry logic: exponential backoff (1s, 2s, 4s), max 3 retries, 10s timeout per attempt
- [x] POST body: { run_id, agent_id, status, output, events?: [...] } (events if include_full_timeline)

### UI Polish + Production Hardening
- [x] Dashboard page — summary cards (agents, runs 24h, failures, awaiting approval, active runs, models, secrets, tools) + quick links + recent runs
- [x] Agent edit functionality (EditAgentDialog — name, description, chat model, collection, system prompt, temperature, max_tokens, top_p)
- [ ] Rate limiting (per-key), input validation, error boundaries
- [ ] Multi-platform builds (Linux/macOS/Windows)
- [ ] README + quickstart + demo + auth examples
- [ ] Performance testing (1k runs, 10k vectors)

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

### Recommended Development Order (Updated Feb 9, 2026)
Steps 1–8 are complete. The remaining work focuses on the **run executor**
(the critical missing piece that makes durable runs actually execute),
followed by polish and production readiness.

1. ~~**PocketBase-style auth** — admin key, client key generation, route protection~~ ✅
2. ~~**Collections + memory schema** — tables, FKs, sqlite-vec setup~~ ✅
3. ~~**Ingestion pipeline** — chunk → embed → store (Bun.file + embedding client)~~ ✅
4. ~~**RAG Search Tester** — `/api/collections/:id/search` + UI~~ ✅
5. ~~**Tool registry + HTTP proxy** — tools table + JSON Schema + Network Inspector~~ ✅
6. ~~**Tool Playground** — `/api/tools/:id/test` + auto-form UI~~ ✅
7. ~~**Runs table + state machine** — DDL + RunService + EventService + API routes~~ ✅
8. ~~**HITL UI** — approval queue, payload editor, approve/reject, monitoring page~~ ✅
9. ~~**Durable Run Executor** — `executeRun()` background loop (LLM↔tool calling, event logging, HITL pauses)~~ ✅
10. ~~**JSON Schema validation** — validate tool call args before HTTP execution (fail fast)~~ ✅
11. ~~**Async callbacks** — `callback_url` support for fire-and-forget integration~~ ✅
12. ~~**Dashboard + polish** — summary cards, agent edit, Settings API key UI~~ ✅
13. **Production hardening** — README, multi-platform builds, rate limiting ← **NEXT**

### Status: Core Complete (Feb 9, 2026)
All core features (1–12) are implemented and runtime-tested. The durable run executor drives runs end-to-end through the LLM↔tool loop with event logging, HITL pauses, JSON Schema validation, and async callbacks. Dashboard, agent edit, and Settings API key management are all wired.

**Remaining:** Production hardening — README, multi-platform builds, rate limiting, error boundaries, performance testing.
