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
- [x] Ephemeral chat endpoint (`/api/agents/:id/chat`) — **non-streaming, returns JSON**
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
- [x] Durable run executor (`executor.ts`) — LLM↔tool loop with event logging
- [x] HITL (requires_approval → pause/approve/reject with payload editing)
- [x] Async callbacks (exponential backoff, run_callbacks table)
- [x] PocketBase-style auth (admin/client keys, scoped access)
- [x] Dashboard, Settings, Monitoring UI pages
- [x] Agent detail with Chat + Tools + Overview tabs
- [x] 15 bug fixes from manual testing pass
- [x] RAG auto-attachment (search_memory auto-attach when collection linked)
- [x] Architectural review (type safety, DRY, validation, error handling)

### Completed: TanStack AI Transformation — Phase 1 + Phase 2

The codebase has been realigned from "custom agent runtime" to "infrastructure runtime for TanStack AI". See `TRANSFORMATION_PLAN.md` for the full analysis.

**Phase 1 — Streaming Server + Simplified Executor**:
- Chat endpoints: JSON response → AG-UI SSE via `toServerSentEventsResponse()`
- Executor: 600 LOC custom LLM↔tool loop → ~90 LOC `logAndForward()` async generator
- Events: custom types → raw AG-UI events stored directly
- Types: custom `ChatMessage`/`ChatResponse` deleted → TanStack AI types used directly
- Deleted: `ToolCallTracker`, custom agentic loop, `runAgentChat()` wrapper

**Phase 2 — Console Chat → useChat()**:
- Created `ui/components/chat/chat-panel.tsx` — `useChat()` streaming wrapper (213 LOC)
- Created `ui/components/chat/message-parts.tsx` — typed `UIMessage.parts` renderer (157 LOC)
- Created `ui/components/chat/tool-call-card.tsx` — state-aware tool visualization (220 LOC)
- Refactored `ui/pages/agent-detail.tsx` — Chat tab now uses `<ChatPanel>`

**What stayed unchanged**:
- All CRUD APIs and their handlers
- Tool bridge (`rowToServerTool`, `executeHttpTool`, `executeInternalTool`)
- RAG pipeline (chunking, embeddings, vector search)
- Auth system (middleware, key scoping)
- Database schema (agents, models, secrets, tools, collections, etc.)
- UI pages (dashboard, knowledge, tools, settings, monitoring)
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

### Validation
```bash
# Test streaming
curl -N -X POST http://localhost:4631/api/agents/AGENT_ID/chat \
  -H "Content-Type: application/json" \
  -d '{"messages":[{"role":"user","content":"Hello"}]}'
# Should see: data: {"type":"RUN_STARTED",...}\n\n etc.

# Test durable run
curl -N -X POST http://localhost:4631/api/agents/AGENT_ID/runs \
  -H "Content-Type: application/json" \
  -d '{"input":{"message":"Hello"},"stream":true}'
# Should see SSE events AND events table should have rows
```

---

## Transformation Phase 2 — Console Chat → useChat() ✅ COMPLETE

**Goal**: Admin console uses `@tanstack/ai-react` for chat. Streaming tokens, tool call cards, inline approval.

### Tasks

- [x] **Created `ui/components/chat/chat-panel.tsx`** (213 LOC)
  - `useChat()` + `fetchServerSentEvents()` wrapper
  - Props: `agentId`
  - Message list with auto-scroll + input + loading/thinking state
  - Handles `addToolApprovalResponse()` for inline HITL

- [x] **Created `ui/components/chat/message-parts.tsx`** (157 LOC)
  - Renders `UIMessage.parts` array
  - TextPart → inline markdown (bold, italic, code blocks, lists)
  - ThinkingPart → collapsible Brain icon with content
  - ToolCallPart → delegates to ToolCallCard

- [x] **Created `ui/components/chat/tool-call-card.tsx`** (220 LOC)
  - Renders tool call with name, arguments, state badge
  - `approval-requested` state → approve/deny buttons (calls `addToolApprovalResponse`)
  - `executing` state → spinner
  - `output-available` → collapsible result display
  - `output-error` → error display with AlertCircle

- [x] **Refactored `ui/pages/agent-detail.tsx`**
  - Chat tab uses `<ChatPanel agentId={agentId} />`
  - Deleted manual useState, fetch, renderMarkdown
  - Overview tab and Tools tab unchanged

### Validation
- Open agent detail → Chat tab → send message → streaming tokens appear
- Tool calls render inline with state transitions
- `requires_approval` tools show approve/deny buttons inline

---

## Transformation Phase 3 — Monitoring + Polish ← NEXT

**Goal**: Monitoring page renders AG-UI events natively. Run replay works. Chat playground uses ChatPanel. Docs updated.

### Tasks

- [ ] **Refactor `ui/pages/monitoring.tsx`**
  - Render AG-UI event types with type-specific UI
  - RUN_STARTED → header, TEXT_MESSAGE → text, TOOL_CALL → cards, STEP → thinking, RUN_FINISHED → completion badge + usage
  - Color coding by event category

- [ ] **Add run replay UI**
  - Backend endpoint already exists: `GET /api/runs/:id/replay` (completed in Phase 1)
  - Monitoring page "Replay" button on completed runs
  - Uses `useChat()` with custom `stream()` adapter for replay

- [ ] **Refactor `ui/pages/chat.tsx`** (Chat Playground)
  - Replace hand-rolled chat code with `<ChatPanel>` component (from Phase 2)
  - Keep agent selector dropdown
  - Remove duplicate message state management and streaming logic

- [ ] **Update docs**
  - README.md quick-start with `useChat()` + PocketAgents example
  - Verify AGENTS.md, PRD.md, DESIGN_GUIDELINES.md are consistent

- [x] **DB migration** (completed in Phase 1)
  - Events table simplified (no `level` column, AG-UI strings)
  - `conversations` table created

### Validation
- Monitoring page shows AG-UI event types with proper icons/badges
- Click "Replay" on a completed run → see streaming replay
- External TanStack AI app connects with `useChat()` → works end-to-end

---

## Post-Transformation Backlog

These items become available after the transformation is complete:

- [ ] Multi-turn conversation persistence (conversations table + UI)
- [ ] Rate limiting (per-key)
- [ ] Error boundaries in React UI
- [ ] Performance testing (1k runs, 10k vectors)
- [ ] Multi-platform builds (Linux x64, macOS x64/arm64)
- [ ] OpenAPI spec generation
- [ ] Code snippet generator in UI (TypeScript, Python, Go)

---

## Testing Checklist (Post-Transformation)

### A. Streaming Chat
- [ ] Send message → see SSE events stream (curl)
- [ ] Console chat → streaming tokens appear
- [ ] Chat with tools → tool call cards show inline
- [ ] Chat with `requires_approval` tool → approve/deny buttons work
- [ ] Chat with RAG collection → context injected (verify via response quality)
- [ ] Stop mid-stream → clean abort
- [ ] Error from LLM → graceful error display

### B. Durable Runs
- [ ] Create run → SSE events stream + events in DB
- [ ] Monitoring page → run detail shows AG-UI events
- [ ] Replay a completed run → streaming replay works
- [ ] Run with callback URL → callback fires on completion
- [ ] Run with `requires_approval` tool → server-side approval queue works

### C. External Client
- [ ] Connect with `useChat()` + `fetchServerSentEvents()` from external app
- [ ] Auth via `Authorization: Bearer pk_client_xxx` header
- [ ] Client key scoped to agent → can only access that agent

### D. Backward Compatibility
- [ ] All CRUD endpoints still work (agents, models, secrets, tools, collections)
- [ ] Tool playground still works
- [ ] RAG search tester still works
- [ ] File upload + ingestion still works
- [ ] Dashboard metrics still accurate

---

## Success Metrics

**Technical**: Single binary < 100MB. Startup < 2s. Streaming first token < 500ms. 1000 runs/day.

**Architecture**: Chat handler < 50 LOC. Executor < 80 LOC. Zero custom streaming protocol code.

**User**: `useChat()` connects to PocketAgents in 5 minutes. Backend engineer deletes custom agent infrastructure.
