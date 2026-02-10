# Implementation Plan & Milestones
## Pocket Agents — 2–3 Month Execution Plan

This document tracks **execution goals**, **milestones**, and **current status**. It is the single place for TODOs and sequencing.

---

## Current Status (updated Feb 9, 2026 — RAG auto-attachment complete, testing phase)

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

**Milestone 3 — Tool Registry + Runs + HITL complete:**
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
- [x] **Durable Run Executor** — `engine/runtime/executor.ts` — LLM↔tool calling loop with event logging, HITL pauses, error handling
- [x] **JSON Schema validation** — `validateToolArgs()` validates required fields + type checking before HTTP execution
- [x] **HITL resume logic** — `resumeRunAfterApproval()` picks up pending tool call, executes it, re-enters LLM loop

**Milestone 4 — Executor + Callbacks + Polish complete:**
- [x] Durable run executor wired into routes (POST runs → executeRun, POST approve → resumeRunAfterApproval)
- [x] Async callbacks (fireCallbackIfNeeded with exponential backoff, run_callbacks table)
- [x] Dashboard page (8 summary cards, quick links, recent runs with status badges)
- [x] Agent edit functionality (EditAgentDialog — name, description, model, collection, system prompt, temperature/max_tokens/top_p)
- [x] Settings UI: Auth Keys tab (create admin/client keys, agent scope selection, revoke, copy-on-create)
- [x] Runtime tested: end-to-end run execution verified with Gemini 2.5 Flash (pending → running → completed, event timeline logged)

**Architectural Review + Refactoring Pass (completed Feb 9, 2026):**
- [x] **[SPEC_VIOLATION FIXED]** Strict JSON Schema validation in `executeHttpTool` + `executeInternalTool` (PRD §4.4)
- [x] **Shared `validateToolArgs()`** extracted to `engine/utils/validation.ts` — used by executor (HITL resume), runtime tools (main loop), and routes (tool playground)
- [x] **Configurable `max_iterations`** via `AgentConfig.max_iterations` (default 20, was hardcoded)
- [x] **Type safety improved** — isolated `as any` casts into single factory function in `agent-engine.ts` (7 → 1)
- [x] **HTTP tool error classification** — distinguishes timeout, network, and system errors with `errorType` field
- [x] **DRY: shared `resolveSecretPlaceholders`** extracted to `engine/utils/secrets.ts` (was duplicated in runtime/tools.ts + api/tools.ts), also fixed N+1 secret query
- [x] **Embedding fetch timeouts** — all 3 providers (OpenAI-compatible, Google, Ollama) now use `AbortSignal.timeout(30s)`
- [x] **Empty embedding response guards** — all 3 providers throw on empty API responses
- [x] **Typed route helpers** extracted to `engine/server/helpers.ts` — `getParams<T>()`, `notFound()`, `badRequest()`, `serverError()`
- [x] **~20 unsafe param casts eliminated** from routes.ts, **~12 catch blocks deduplicated** via helpers
- [x] **Consolidated provider base URLs** in agent-engine.ts into single `PROVIDER_BASE_URLS` registry
- [x] `bun run check` passes (0 engine errors, only pre-existing UI lint warnings)

**Manual Testing Bug-Fix Pass (completed Feb 9, 2026):**
- [x] **B1**: Secret deletion guard — `DELETE /api/secrets/:id` returns 409 with linked model names; UI shows amber warning
- [x] **C1**: Chat markdown rendering — `renderMarkdown()` for assistant messages (bold, italic, code, headers, lists)
- [x] **C2**: Chat auto-scroll — `useEffect` depends on `messages.length`
- [x] **C3**: Empty assistant responses — fallback message shown
- [x] **C4**: Top P field added to Create Agent drawer (parity with Edit)
- [x] **C5**: Knowledge Collection selector added to Create Agent drawer
- [x] **D1**: Ingestion status polling (3s interval while files pending/processing)
- [x] **D2**: File management — `DELETE /api/files/:id` + `POST /api/files/:id/retry` + UI buttons
- [x] **D3**: Chunk count computed from files (not stale `item_count` column)
- [x] **D4**: Search result truncation (200 chars) with expand/collapse toggle
- [x] **D5**: Metadata rendered as key-value pairs instead of raw JSON
- [x] **D6**: Knowledge collection selector during agent creation (same as C5)
- [x] **D7**: Collection edit/delete — `PATCH /api/collections/:id` + `CollectionService.update()` + Edit/Delete buttons in header
- [x] **G1**: Empty-state buttons standardized to default (primary) variant across all pages

**RAG Auto-Attachment (completed Feb 9, 2026):**
- [x] `ToolService.ensureSearchMemoryTool()` — idempotent creation of built-in `search_memory` internal tool
- [x] `syncSearchMemoryTool()` in `agents.ts` — auto-attach on agent create/update when `knowledge_collection_id` is set, auto-detach when cleared
- [x] Detach guard — `ToolService.detachFromAgent()` returns 409 if removing `search_memory` while collection is linked
- [x] Runtime context binding — `buildAgentTools(agentId, collectionId)` pre-binds collection to `search_memory` handler
- [x] `handleSearchMemory()` uses pre-bound collection fallback — LLM only provides `query`
- [x] Chat + executor both pass `agent.knowledge_collection_id` to `buildAgentTools()`
- [x] UI: Lock icon + disabled detach button for auto-attached `search_memory` in Agent Detail Tools tab

**Remaining — v1 Release (production hardening):**
- [ ] End-to-end regression testing (see updated testing checklist below)
- [ ] README + quickstart guide + auth examples
- [ ] Multi-platform builds (Linux x64, macOS x64/arm64)
- [ ] Rate limiting (per-key)
- [ ] Error boundaries in React UI
- [ ] Performance testing (1k runs, 10k vectors)

**v2 Backlog:**
- [ ] Streaming chat (SSE/WebSocket for token-by-token responses)
- [ ] Passive RAG injection (auto-prepend relevant chunks to system prompt)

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

## Milestone 5 — Refinement (Feedback Pass) (1 week)
**Goal**: Make it feel like a "Complete Agent Runtime" based on user feedback.

### 5.1 Agent Lifecycle
- [ ] Add `version` to `agents` table (increment on config change)
- [ ] Add "Clone as New Version" action in UI
- [ ] Metrics aggregation: Success %, Avg Latency, Tool Usage (SQL queries on `runs` / `events`)

### 5.2 Passive RAG
- [ ] Middleware to query collection before LLM call
- [ ] Inject top-k chunks into system/user message header
- [ ] Ensure `search_memory` is still available for deep dives

### 5.3 Streaming Chat
- [ ] Enable `stream: true` in `POST /api/agents/:id/chat`
- [ ] Use TanStack AI streaming protocol
- [ ] UI: Stream tokens + "Thinking" UI for reasoning models

### 5.4 Tool Observability
- [ ] Compute tool health metrics (success/error/latency) from `events` table
- [ ] UI: "Tool Health" cards in Agent/Tool details

### 5.5 Integration Story
- [ ] Generate `openapi.json` from route definitions
- [ ] Create "Code Snippets" component in UI (TS/Python/Go)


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

### Recommended Order (Updated Feb 9, 2026)
Steps 1–15 complete. All features implemented + architectural review passed + first bug-fix pass done.
The remaining work is **regression testing → RAG chat integration → production hardening → release**.

1. ~~**PocketBase-style auth** — admin key, client key generation, route protection~~ ✅
2. ~~**Collections + memory schema** — tables, FKs, sqlite-vec setup~~ ✅
3. ~~**Ingestion pipeline** — chunk → embed → store (Bun.file + embedding client)~~ ✅
4. ~~**RAG Search Tester** — `/api/collections/:id/search` + UI~~ ✅
5. ~~**Tool registry + HTTP proxy** — tools table + JSON Schema + Network Inspector~~ ✅
6. ~~**Tool Playground** — `/api/tools/:id/test` + auto-form UI~~ ✅
7. ~~**Runs table + state machine** — DDL + RunService + EventService + API routes~~ ✅
8. ~~**HITL UI** — approval queue, payload editor, approve/reject, monitoring page~~ ✅
9. ~~**Durable Run Executor** — `executeRun()` background loop~~ ✅
10. ~~**JSON Schema validation** — validate tool call args before HTTP execution~~ ✅
11. ~~**Async callbacks** — `callback_url` support for fire-and-forget integration~~ ✅
12. ~~**Dashboard + polish** — summary cards, agent edit, Settings API key UI~~ ✅
13. ~~**Architectural review** — spec violation fix, type safety, DRY, embeddings robustness~~ ✅
14. ~~**End-to-end manual testing** — first pass complete~~ ✅
15. ~~**Bug fixes** — 15 fixes across settings, agents, knowledge, UI consistency~~ ✅
16. **Refinement Pass (The "Complete Product" Polish)** ← **NEXT**
    - **Agent Lifecycle**: Versions column, metrics aggregation
    - **Passive RAG**: Auto-inject context middleware
    - **Tool Observability**: Health stats in UI
    - **Streaming**: TanStack AI stream support in `/chat`
    - **Integration**: OpenAPI + Snippets
17. **Regression testing**
18. **README + quickstart guide**
19. **Release v1**


---

## Manual Testing Checklist (v1 Release Gate)

Work through each section top-to-bottom. Every failure → file a bug, fix it, re-test.

> **Note (Feb 9, 2026):** First-pass testing completed. Sections B–D + General UI had bugs that
> have now been fixed (15 fixes total). This checklist should be re-run as a regression test
> to confirm all fixes work correctly in the browser.

### A. Fresh Start (clean slate)
- [ ] Delete `pa_data/` and start server — verify it creates dirs, generates encryption key
- [ ] Hit `/health` and `/ready` — both return `{ status: "ok" }`
- [ ] Load `http://localhost:4631/` — dashboard renders with zero-state (0 agents, 0 runs)

### B. Settings: Models + Secrets
- [ ] Create a secret (e.g. OpenAI API key) via Settings UI
- [ ] Create a **chat** model (e.g. `gpt-4.1-mini` / `gemini-2.5-flash`) linked to the secret
- [ ] Create an **embedding** model (e.g. `text-embedding-3-small`) linked to the secret
- [ ] Verify models + secrets show in Settings lists
- [ ] Delete a secret that is linked to a model → verify **amber warning banner** shows model names (409 guard) ← *FIXED*
- [ ] Delete a secret that is NOT linked to any model → verify it deletes successfully

### C. Agents: CRUD + Chat
- [ ] Create an agent via Agents page (name, description, pick chat model, **Top P**, **Knowledge Collection**) ← *Top P + Collection selector ADDED*
- [ ] Verify empty-state "Create Your First Agent" button uses **primary style** (not outline) ← *FIXED*
- [ ] Open agent detail → Overview tab shows correct model, timestamps
- [ ] Open agent detail → Chat tab → send a message → get a **markdown-formatted** response ← *FIXED*
- [ ] Verify chat **auto-scrolls** to latest message ← *FIXED*
- [ ] Send a message that triggers an empty response → verify fallback text appears ← *FIXED*
- [ ] Edit agent (change name, description, system prompt, temperature) → verify changes persist
- [ ] Delete agent → verify it disappears from list

### D. Knowledge: Collections + RAG
- [ ] Create a collection (pick embedding model) via Knowledge page
- [ ] Open collection → verify **Edit** and **Delete** buttons in header ← *ADDED*
- [ ] Edit collection name/description → verify changes persist ← *ADDED*
- [ ] Upload a `.txt` or `.md` file via drag-and-drop
- [ ] Verify ingestion status transitions: pending → processing → completed (**live polling, no refresh needed**) ← *FIXED*
- [ ] Check document list shows file + chunk count; header badge shows **correct total chunks** ← *FIXED*
- [ ] Click **Delete** (trash icon) on a file → verify file removed ← *ADDED*
- [ ] Upload a file that fails ingestion → verify **Retry** button appears ← *ADDED*
- [ ] Switch to RAG Search Tester tab → query → verify results with similarity scores
- [ ] Verify search result text is **truncated** with "Show more" toggle ← *FIXED*
- [ ] Verify metadata displays as **key-value pairs** (not raw JSON) ← *FIXED*
- [ ] Delete the collection → verify redirect to Knowledge page ← *ADDED*
- [ ] Attach collection to an agent → chat with the agent → _Note: RAG auto-injection into `/chat` is not yet implemented_

### E. Tools: Create + Test + Attach
- [ ] Create an HTTP tool via Tools page (e.g. a simple GET endpoint like httpbin.org)
- [ ] Open tool detail → Playground tab → test with sample parameters → verify response
- [ ] Verify Network Inspector shows request/response headers
- [ ] Create a tool with `requires_approval: true`
- [ ] Attach both tools to an agent via Agent Detail → Tools tab
- [ ] Verify HITL badge shows on the approval-required tool

### F. Runs: Durable Execution + HITL
- [ ] Create a run via `POST /api/agents/:id/runs` with `{ "input": { "message": "..." } }`
- [ ] Verify run transitions: pending → running → completed
- [ ] Check Monitoring page shows the run with correct status badge
- [ ] Click into run → Timeline tab shows events (run_started, llm_call, run_completed)
- [ ] Trigger a run that uses the `requires_approval` tool
- [ ] Verify run pauses at `awaiting_approval` — approval queue shows it
- [ ] Approve the tool call (try with and without payload override) → run completes
- [ ] Reject a tool call → run fails with reason
- [ ] Delete a run → verify it disappears

### G. Runs: Callback
- [ ] Start a webhook listener (e.g. `bun serve` a simple server, or use webhook.site)
- [ ] Create a run with `callback_url` → verify callback fires on completion
- [ ] Verify callback payload contains `run_id`, `status`, `output`

### H. Auth (Production Mode)
- [ ] Restart server with `--admin-key mykey123`
- [ ] Verify all mutating routes return 401 without auth header
- [ ] Verify `Authorization: Bearer mykey123` grants admin access
- [ ] Create an API key (admin scope) → verify it works for admin routes
- [ ] Create a client key scoped to one agent → verify it can only access that agent's chat/runs
- [ ] Revoke a key → verify it stops working

### I. Edge Cases + Error Handling
- [ ] Create a tool with bad URL → trigger run → verify graceful error (run fails, not crash)
- [ ] Send chat with no tools attached → verify clean response (no tool-related errors)
- [ ] Upload a non-supported file type → verify error message
- [ ] Send malformed JSON to POST endpoints → verify 400 responses
- [ ] Hit a nonexistent route → verify 404

### J. Binary Build
- [ ] Run `bun run build` → verify `pocket-agents` binary is produced
- [ ] Run `./pocket-agents serve` → verify it starts, serves UI, handles API calls
- [ ] Check binary size (target: <100MB)
- [ ] Check cold start time (target: <2s)

---

### Status: Bug-Fix Pass Complete → Regression Testing (Feb 9, 2026)
All 4 milestones complete. Architectural review passed. First manual testing pass identified
15 bugs; all have been fixed (see "Manual Testing Bug-Fix Pass" section above). The testing
checklist has been updated with regression items marked ← *FIXED* / ← *ADDED*.

**Immediate next steps:**
1. **Re-run the testing checklist** in the browser to confirm all 15 fixes work
2. **RAG chat integration** — auto-inject collection context into `/api/agents/:id/chat`
3. **README + quickstart guide** + auth examples
4. **Multi-platform builds** → release v1

---

### New API Endpoints Added (Bug-Fix Pass)

| Method | Endpoint | Description |
|--------|----------|-------------|
| `PATCH` | `/api/collections/:id` | Edit collection name/description |
| `DELETE` | `/api/files/:id` | Delete a file + its vectors/items |
| `POST` | `/api/files/:id/retry` | Reset failed file for re-ingestion |

Existing `DELETE /api/secrets/:id` now returns **409 Conflict** with `{ models: [...] }` if the secret is linked to models.
