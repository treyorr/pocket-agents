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
- [x] Provider API Key encryption (AES-256)
- [x] Structured logging (JSONL)
- [x] Health checks, graceful shutdown, WAL checkpoint
- [x] React SPA + TanStack Router + TanStack Query
- [x] Models + Provider API Keys CRUD (admin-only in prod)
- [x] Agents CRUD (admin-only in prod)
- [x] Ephemeral chat endpoint (`/api/agents/:id/chat`) — **streaming AG-UI SSE**
- [x] Collections + memory schema (BLOB embeddings, JS cosine similarity)
- [x] Embedding client (OpenAI, Google, Ollama)
- [x] Ingestion pipeline (chunk → embed → batch store)
- [x] Collections CRUD + file upload + search endpoint
- [x] Knowledge UI (collections grid, file upload, RAG search tester)
- [x] Tool registry + HTTP proxy gateway (provider keys injection, URL interpolation)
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
- Database schema (agents, models, provider_keys, tools, collections, etc.)
- Dashboard, Knowledge, Settings pages
- All TanStack Query CRUD hooks

---

## Transformation Phase 1 — Streaming Server ✅ COMPLETE

**Goal**: `/api/agents/:id/chat` returns AG-UI SSE. Any `useChat()` client can connect.

### Tasks

- [x] **Created `engine/runtime/resolve.ts`** — shared `resolveAgent()` function
  - Central pipeline: agent → model → provider key → adapter → tools → RAG → config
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
  - Summary cards: total runs, awaiting approval, models, provider keys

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

## Phase 8: Enhancing Tool Security and UX ✅ COMPLETE

**Goal**: Secure internal tools and improve JSON editing experience.

- [x] **Backend blocks updates to internal tools**
- [x] **Install frontend dependencies** (react-simple-code-editor, prismjs)
- [x] **Create JsonEditor component** — syntax highlighting, formatting, validation
- [x] **Update Tool Detail** — use JsonEditor, read-only mode for internal tools
- [x] **Fix PrismJS "Prism is not defined" error**
- [x] **Add JsonEditor to Tools Page modal**

## Phase 9: Settings UX Improvements ✅ COMPLETE

**Goal**: Clarify distinction between Provider API Keys and App API Keys.

- [x] **Rename "Secrets" to "Provider API Keys"**
- [x] **Rename "API Keys" to "PocketAgents API Keys"**
- [x] **Reorder Settings sections** (Provider API Keys -> Models -> PocketAgents API Keys -> System Info)

## Phase 10: Admin Authentication UI ← DEFERRED

**Goal**: Implement UI for Admin Authentication to support production mode (`--admin-key`).

- [ ] **Global 401 Interceptor** — detect unauthorized requests
- [ ] **Admin Login Modal** — prompt for admin key
- [ ] **Local Storage Persistence** — save key as `pa_admin_key`
- [ ] **API Client Update** — attach `Authorization: Bearer <key>` to all requests

## Phase 11: Documentation & Polish ✅ COMPLETE

**Goal**: Ensure all project documentation is up-to-date and reflects the v1 state.

- [x] **Update README.md**
- [x] **Update PRD.md**
- [x] **Update DESIGN_GUIDELINES.md**
- [x] **Update IMPLEMENTATION_PLAN.md**

---

## Success Metrics

**Technical**: Single binary < 100MB. Startup < 2s. Streaming first token < 500ms. 1000 runs/day.

**Architecture**: Chat handler < 50 LOC. Executor < 100 LOC. Zero custom streaming protocol code.

**User**: `useChat()` connects to PocketAgents in 5 minutes. Backend engineer deletes custom agent infrastructure.
