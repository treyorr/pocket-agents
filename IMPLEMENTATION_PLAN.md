# Implementation Plan & Milestones
## PocketAgents — TanStack AI Infrastructure Runtime

This document tracks execution goals, milestones, and current status.

---

## Current Status (February 10, 2026)

### Completed (v0.1 — Pre-Transformation)

All original milestones are done. The codebase has a working agent runtime with:

- [x] Bun.serve() with fullstack dev server + SPA fallback
- [x] libsql + WAL + migrations (all tables)
- [x] Config system (CLI flags, --admin-key for prod mode)
- [x] Secrets encryption (AES-256)
- [x] Structured logging (JSONL)
- [x] Health checks, graceful shutdown, WAL checkpoint
- [x] React SPA + TanStack Router + TanStack Query
- [x] Models + Secrets CRUD (admin-only in prod)
- [x] Agents CRUD (admin-only in prod)
- [x] Ephemeral chat endpoint (`/api/agents/:id/chat`) — **streaming AG-UI SSE**
- [x] Collections + memory schema (BLOB embeddings, JS cosine similarity)
- [x] Embedding client (OpenAI, Google, Ollama)
- [x] Ingestion pipeline (chunk → embed → batch store)
- [x] Collections CRUD + file upload + search endpoint
- [x] Knowledge UI (collections grid, file upload, RAG search tester)
- [x] Tool registry + HTTP proxy gateway (secrets injection, URL interpolation)
- [x] Tool playground with Network Inspector
- [x] TanStack AI tool bridge (`ToolRow` → `toolDefinition().server()`)
- [x] JSON Schema validation before HTTP execution
- [x] Built-in internal tools (search_memory, list_tools, list_collections)
- [x] Durable run executor — `logAndForward()` async generator with event logging
- [x] HITL (requires_approval → streaming approval via `addToolApprovalResponse()` + server-side for async runs)
- [x] Async callbacks (exponential backoff, run_callbacks table)
- [x] PocketBase-style auth (admin/client keys, scoped access)
- [x] Dashboard, Settings, Monitoring UI pages
- [x] Agent detail with Chat + Tools + Overview tabs
- [x] 15 bug fixes from manual testing pass
- [x] RAG auto-attachment (search_memory auto-attach when collection linked)
- [x] Architectural review (type safety, DRY, validation, error handling)

### Completed: TanStack AI Transformation — Phases 1, 2 & 3

The codebase has been fully realigned from "custom agent runtime" to "infrastructure runtime for TanStack AI".

**Phase 1 — Streaming Server + Simplified Executor**:
- Chat endpoints: JSON response → AG-UI SSE via `toServerSentEventsResponse()`
- Executor: 600 LOC custom LLM↔tool loop → ~90 LOC `logAndForward()` async generator
- Events: custom types → raw AG-UI events stored directly
- Types: custom `ChatMessage`/`ChatResponse` deleted → TanStack AI types used directly
- Deleted: `ToolCallTracker`, custom agentic loop, `runAgentChat()` wrapper

**Phase 2 — Console Chat → useChat()**:
- Created `ui/components/chat/chat-panel.tsx` — `useChat()` streaming wrapper (213 LOC)
- Created `ui/components/chat/message-parts.tsx` — typed `UIMessage.parts` renderer (157 LOC)
- Created `ui/components/chat/tool-call-card.tsx` — state-aware tool visualization (221 LOC)
- Refactored `ui/pages/agent-detail.tsx` — Chat tab now uses `<ChatPanel>`

**Phase 3 — Monitoring + Polish**:
- Monitoring page renders AG-UI events with type-specific icons, badges, and summaries
- Run replay UI — "Replay" button on completed/failed runs, `<ReplayPanel>` streams stored events through `useChat()`
- Created `ui/components/chat/replay-panel.tsx` — custom `stream()` adapter for replaying stored AG-UI events (235 LOC)
- Chat playground (`ui/pages/chat.tsx`) uses `<ChatPanel>` — no hand-rolled chat code
- Documentation updated

### Completed: Tools UI Overhaul

Post-transformation polish to distinguish HTTP tools (user-created) from internal/system tools (runtime-provided):

- [x] **Create tool restricted to HTTP-only** — internal tools provided by runtime, not user-creatable
- [x] **Internal tool delete protection (server)** — `ToolService.deleteById()` blocks with 403 for internal tools
- [x] **Internal tool delete protection (UI)** — Lock icon replaces delete button, "System" badge on cards
- [x] **Tool update API** — `PATCH /api/tools/:id` endpoint + `ToolService.update()` method
- [x] **Tool edit UI tab** — Edit tab on tool detail for description, parameters, config, approval settings
- [x] **`useUpdateTool` hook** — TanStack Query mutation for PATCH with cache invalidation
- [x] **`UpdateToolInput` type** — Shared type for partial tool updates

**What stayed unchanged through all transformations**:
- All CRUD APIs and their handlers
- Tool bridge (`rowToServerTool`, `executeHttpTool`, `executeInternalTool`)
- RAG pipeline (chunking, embeddings, vector search)
- Auth system (middleware, key scoping)
- Database schema (agents, models, secrets, tools, collections, etc.)
- Dashboard, Knowledge, Settings pages
- All TanStack Query CRUD hooks

---

## Transformation Phase 1 — Streaming Server ✅ COMPLETE

**Goal**: `/api/agents/:id/chat` returns AG-UI SSE. Any `useChat()` client can connect.

### Tasks

- [x] **Created `engine/runtime/resolve.ts`** — shared `resolveAgent()` function
  - Central pipeline: agent → model → secret → adapter → tools → RAG → config
  - Returns `{ adapter, systemPrompts, tools, agentConfig, modelOptions }`
  - Both chat and run endpoints call this

- [x] **Created `engine/runtime/rag.ts`** — `buildRagContext()` function
  - Passive RAG: embed user query → search collection → return top-5 as context string
  - Called by `resolveAgent()` when `knowledge_collection_id` is set
  - Graceful degradation (logs warnings, returns null on failure)

- [x] **Simplified `engine/agent-engine.ts`**
  - Keeps `resolveAdapter()` (provider adapter factory) + `buildModelOptions()`
  - Deleted `runAgentChat()` wrapper — `chat()` called directly in endpoints
  - Provider-specific model options (Google, Ollama, OpenAI-compatible)

- [x] **Rewrote `engine/api/chat.ts`** — streaming endpoint
  - ~65 LOC: resolveAgent() → chat() → toServerSentEventsResponse()
  - Extracts last user message for passive RAG injection
  - Input validation, error handling with 502 responses

- [x] **Rewrote `engine/runtime/executor.ts`** — `logAndForward()` async generator
  - ~90 LOC (down from 608): tees AG-UI events to DB while forwarding to client
  - Batch-flushes events (10 per batch or on significant events)
  - Run status transitions (running → completed/failed)
  - Keeps `fireCallbackIfNeeded()` with exponential backoff

- [x] **Rewrote `engine/api/runs.ts`** — durable run endpoint
  - `handleRun()`: resolveAgent() → chat() → logAndForward() → toServerSentEventsResponse()
  - `replayRun()`: reads events from DB, streams as SSE via async generator
  - Callback URL support preserved

- [x] **Deleted `ToolCallTracker`** from `engine/runtime/tools.ts`
  - AG-UI events carry tool call metadata natively
  - Kept: `buildAgentTools()`, `rowToServerTool()`, `executeHttpTool()`, `executeInternalTool()`

- [x] **Cleaned up `engine/shared/types.ts`**
  - Deleted `ChatMessage`, `ChatResponse`, `ChatRequest` types
  - EventRow uses AG-UI format (no `level` column)
  - All DB row types preserved

- [x] **Updated `engine/server/routes.ts`**
  - Chat route wired to streaming `handleChat()`
  - Runs route wired to streaming `handleRun()`
  - Added `GET /api/runs/:id/replay` route → `replayRun()`

- [x] **Added `@tanstack/ai-react`** to package.json

- [x] **DB migration** — events table simplified
  - `level` column removed (AG-UI events don't have severity)
  - `conversations` table added
  - Event type values are AG-UI strings

---

## Transformation Phase 2 — Console Chat → useChat() ✅ COMPLETE

**Goal**: Admin console uses `@tanstack/ai-react` for chat. Streaming tokens, tool call cards, inline approval.

### Tasks

- [x] **Created `ui/components/chat/chat-panel.tsx`** (213 LOC)
  - `useChat()` + `fetchServerSentEvents()` wrapper
  - Props: `agentId`, `agentName`, `missingKey`
  - Message list with auto-scroll + input + loading/thinking state
  - Handles `addToolApprovalResponse()` for inline HITL

- [x] **Created `ui/components/chat/message-parts.tsx`** (157 LOC)
  - Renders `UIMessage.parts` array
  - TextPart → inline markdown (bold, italic, code blocks, lists)
  - ThinkingPart → collapsible Brain icon with content
  - ToolCallPart → delegates to ToolCallCard

- [x] **Created `ui/components/chat/tool-call-card.tsx`** (221 LOC)
  - Renders tool call with name, arguments, state badge
  - `approval-requested` state → approve/deny buttons (calls `addToolApprovalResponse`)
  - `executing` state → spinner
  - `output-available` → collapsible result display
  - `output-error` → error display with AlertCircle

- [x] **Refactored `ui/pages/agent-detail.tsx`**
  - Chat tab uses `<ChatPanel agentId={agentId} />`
  - Deleted manual useState, fetch, renderMarkdown
  - Overview tab and Tools tab unchanged

---

## Transformation Phase 3 — Monitoring + Polish ✅ COMPLETE

**Goal**: Monitoring page renders AG-UI events natively. Run replay works. Chat playground uses ChatPanel. Docs updated.

### Tasks

- [x] **Refactored `ui/pages/monitoring.tsx`** (808 LOC)
  - Renders AG-UI event types with type-specific UI
  - RUN_STARTED → header, TEXT_MESSAGE → text, TOOL_CALL → cards, STEP → thinking, RUN_FINISHED → completion badge + usage
  - Color coding by event category
  - Summary cards: total runs, awaiting approval, models, secrets

- [x] **Added run replay UI**
  - Created `ui/components/chat/replay-panel.tsx` (235 LOC)
  - Custom `stream()` connection adapter fetches `GET /api/runs/:id/replay`
  - Parses SSE body into `AGUIEvent` objects, feeds through `useChat()`
  - Identical rendering to live sessions (streaming text, tool calls, thinking)
  - "Replay" button in monitoring page on completed/failed runs → Dialog modal

- [x] **Chat playground (`ui/pages/chat.tsx`) uses `<ChatPanel>`**
  - Agent selector dropdown with model badge
  - `<ChatPanel agentId={...} agentName={...} missingKey={...} />`
  - No hand-rolled chat code — fully delegates to useChat()

- [x] **Updated docs**
  - IMPLEMENTATION_PLAN.md updated with current status
  - PRD.md updated to reflect completed transformation
  - TRANSFORMATION_PLAN.md removed (fully consumed)
  - AGENTS.md updated (removed TRANSFORMATION_PLAN.md from source of truth)

- [x] **DB migration** (completed in Phase 1)
  - Events table simplified (no `level` column, AG-UI strings)
  - `conversations` table created

---

## Tools UI Overhaul ✅ COMPLETE

**Goal**: Distinguish HTTP tools from internal/system tools. Protect internal tools. Add edit capabilities.

### Tasks

- [x] **HTTP-only tool creation** — removed "Internal" type option from CreateToolDialog
- [x] **Server-side delete protection** — `ToolService.deleteById()` returns `{ deleted, error }`, blocks internal tools with 403
- [x] **UI delete protection** — Lock icon + "System" badge on internal tool cards, no delete button
- [x] **Tool update API** — `PATCH /api/tools/:id` route + `ToolService.update()` (dynamic SQL SET, config restricted to HTTP type)
- [x] **Tool edit tab** — editable description, parameters JSON, config JSON (HTTP only), requires_approval checkbox, save button
- [x] **Playground hidden for internal tools** — internal tools don't have HTTP endpoints to test
- [x] **`useUpdateTool` hook** — TanStack Query mutation with cache invalidation
- [x] **`UpdateToolInput` type** — shared type in `engine/shared/types.ts`

---

## Phase 4 — Testing, Assessment & Stabilization ← NEXT

**Goal**: Comprehensive testing pass, codebase assessment, bug fixes, and stabilization before new features.

### 4.1 Manual Testing Checklist

#### A. Streaming Chat
- [ ] Send message → see SSE events stream (curl)
- [ ] Console chat → streaming tokens appear
- [ ] Chat with tools → tool call cards show inline
- [ ] Chat with `requires_approval` tool → approve/deny buttons work
- [ ] Chat with RAG collection → context injected (verify via response quality)
- [ ] Stop mid-stream → clean abort
- [ ] Error from LLM → graceful error display

#### B. Durable Runs
- [ ] Create run → SSE events stream + events in DB
- [ ] Monitoring page → run detail shows AG-UI events with correct icons/badges
- [ ] Replay a completed run → streaming replay works (text, tool calls, thinking)
- [ ] Run with callback URL → callback fires on completion
- [ ] Run with `requires_approval` tool → server-side approval queue works

#### C. Tools
- [ ] Create HTTP tool → appears in list
- [ ] Edit tool (description, params, config, approval) → changes persist
- [ ] Internal tools visible with "System" badge + Lock icon
- [ ] Internal tools → cannot be deleted (server returns 403, UI hides button)
- [ ] Tool playground → execute with auto-generated form, Network Inspector works
- [ ] Attach/detach tools on agent → works correctly
- [ ] search_memory auto-attaches when collection linked

#### D. Run Replay
- [ ] Replay completed run → full streaming replay in dialog
- [ ] Replay failed run → shows events up to failure
- [ ] Replay with tool calls → tool call cards render correctly

#### E. External Client
- [ ] Connect with `useChat()` + `fetchServerSentEvents()` from external app
- [ ] Auth via `Authorization: Bearer pk_client_xxx` header
- [ ] Client key scoped to agent → can only access that agent

#### F. Backward Compatibility
- [ ] All CRUD endpoints still work (agents, models, secrets, tools, collections)
- [ ] Tool playground still works
- [ ] RAG search tester still works
- [ ] File upload + ingestion still works
- [ ] Dashboard metrics still accurate

### 4.2 Codebase Assessment

- [ ] **Lint audit** — fix all remaining biome warnings (noArrayIndexKey in agents.tsx, dashboard.tsx, message-parts.tsx; unused variable in executor.ts)
- [ ] **Type safety review** — scan for `any` casts, ensure all public APIs have explicit types
- [ ] **Error handling audit** — verify all API routes return proper error responses
- [ ] **Dead code scan** — identify unused imports, functions, and components
- [ ] **Bundle size check** — `bun build --compile` and verify < 100MB
- [ ] **Startup time** — measure cold start (target < 2s)
- [ ] **LOC audit** — ensure no file exceeds 400 LOC limit (monitoring.tsx is 808 LOC — needs splitting)

### 4.3 Known Issues to Investigate

- [ ] `engine/runtime/executor.ts:120` — unused `EventService` variable import
- [ ] `ui/pages/monitoring.tsx` — 808 LOC, exceeds 400 LOC style limit, needs component extraction
- [ ] `noArrayIndexKey` warnings in message-parts.tsx, agents.tsx, dashboard.tsx — use stable keys
- [ ] `ui/components/chat/message-parts.tsx:61` — stale biome-ignore suppression comment

### 4.4 Performance Validation

- [ ] Vector search latency (target: < 100ms on 1k items)
- [ ] Streaming first token latency (target: < 500ms)
- [ ] DB write throughput for event logging during runs
- [ ] Memory usage under sustained chat sessions

---

## Post-Stabilization Backlog

These items become available after Phase 4 is complete:

- [ ] Multi-turn conversation persistence (conversations table exists, needs UI + API)
- [ ] Rate limiting (per-key)
- [ ] Error boundaries in React UI
- [ ] Performance testing (1k runs, 10k vectors)
- [ ] Multi-platform builds (Linux x64, macOS x64/arm64)
- [ ] OpenAPI spec generation
- [ ] Code snippet generator in UI (TypeScript, Python, Go)

---

## Success Metrics

**Technical**: Single binary < 100MB. Startup < 2s. Streaming first token < 500ms. 1000 runs/day.

**Architecture**: Chat handler < 50 LOC (currently 63). Executor < 100 LOC (currently ~90). Zero custom streaming protocol code.

**User**: `useChat()` connects to PocketAgents in 5 minutes. Backend engineer deletes custom agent infrastructure.
