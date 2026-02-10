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

### In Progress: TanStack AI Transformation

The codebase is being realigned from "custom agent runtime" to "infrastructure runtime for TanStack AI". See `TRANSFORMATION_PLAN.md` for the full analysis.

**What's changing**:
- Chat endpoints: JSON response → AG-UI SSE via `toServerSentEventsResponse()`
- Executor: 600 LOC custom LLM↔tool loop → ~60 LOC `logAndForward()` async generator
- UI chat: hand-rolled useState+fetch → `useChat()` from `@tanstack/ai-react`
- Events: custom types → raw AG-UI events stored directly
- Types: custom `ChatMessage`/`ChatResponse` → TanStack AI `ModelMessage`/`UIMessage`
- Deleted: `ToolCallTracker`, custom agentic loop, manual message state

**What stays unchanged**:
- All CRUD APIs and their handlers
- Tool bridge (`rowToServerTool`, `executeHttpTool`, `executeInternalTool`)
- RAG pipeline (chunking, embeddings, vector search)
- Auth system (middleware, key scoping)
- Database schema (agents, models, secrets, tools, collections, etc.)
- UI pages (dashboard, knowledge, tools, settings, monitoring)
- All TanStack Query CRUD hooks

---

## Transformation Phase 1 — Streaming Server ← NEXT

**Goal**: `/api/agents/:id/chat` returns AG-UI SSE. Any `useChat()` client can connect.

### Tasks

- [ ] **Create `engine/runtime/resolve.ts`** — shared `resolveAgent()` function
  - Extracts agent resolution logic from `chat.ts` and `executor.ts` into one place
  - Returns `{ adapter, systemPrompts, tools, ragContext, agentConfig }`
  - Both chat and run endpoints will call this

- [ ] **Create `engine/runtime/rag.ts`** — `buildRagContext()` function
  - Passive RAG: embed user query → search collection → return top-k as context string
  - Called by `resolveAgent()` when `knowledge_collection_id` is set
  - Returns a system prompt string with relevant chunks

- [ ] **Simplify `engine/agent-engine.ts`**
  - Keep `resolveAdapter()` (provider adapter factory)
  - Delete `runAgentChat()` wrapper — we'll call `chat()` directly
  - Delete `ChatResponse` return type

- [ ] **Rewrite `engine/api/chat.ts`** — streaming endpoint
  - Call `resolveAgent(id)` to get everything
  - Call `chat({ adapter, messages, tools, systemPrompts, agentLoopStrategy: maxIterations(N), stream: true })`
  - Return `toServerSentEventsResponse(stream)`
  - ~40 LOC total (down from ~180)

- [ ] **Rewrite `engine/runtime/executor.ts`** — `logAndForward()` async generator
  - Delete the 600 LOC custom LLM↔tool loop
  - Replace with ~60 LOC async generator that tees AG-UI events to DB
  - `logAndForward(stream, runId)`: for each event, batch-insert to events table, yield to client
  - Handle run status transitions (running → completed/failed)
  - Keep `fireCallbackIfNeeded()` (unchanged)

- [ ] **Update `engine/api/runs.ts`** — durable run endpoint
  - Call `resolveAgent(id)`
  - Call `chat({ stream: true })`
  - Wrap stream with `logAndForward(stream, runId)`
  - Return `toServerSentEventsResponse(loggedStream)`

- [ ] **Delete `ToolCallTracker`** from `engine/runtime/tools.ts`
  - AG-UI events carry tool call metadata
  - Keep `buildAgentTools()`, `rowToServerTool()`, `executeHttpTool()`, `executeInternalTool()`

- [ ] **Clean up `engine/shared/types.ts`**
  - Delete `ChatMessage`, `ChatResponse`, `ChatRequest` types
  - Import `ModelMessage` from `@tanstack/ai` where needed
  - Keep DB row types (AgentRow, ModelRow, ToolRow, etc.)

- [ ] **Update `engine/server/routes.ts`**
  - Wire chat route to new streaming handler
  - Wire runs route to new streaming handler
  - Add `GET /api/runs/:id/replay` route

- [ ] **Add `@tanstack/ai-react`** to package.json

- [ ] **DB migration** — simplify events table
  - Remove `level` column (AG-UI events don't have severity)
  - Add `conversations` table
  - Event type values are now AG-UI strings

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

## Transformation Phase 2 — Console Chat → useChat()

**Goal**: Admin console uses `@tanstack/ai-react` for chat. Streaming tokens, tool call cards, inline approval.

### Tasks

- [ ] **Create `ui/components/chat/chat-panel.tsx`**
  - `useChat()` + `fetchServerSentEvents()` wrapper
  - Props: `agentId`
  - Returns message list + input + loading state

- [ ] **Create `ui/components/chat/message-parts.tsx`**
  - Renders `UIMessage.parts` array
  - TextPart → Markdown rendering
  - ThinkingPart → collapsible "Thinking..." indicator
  - ToolCallPart → state-aware card (executing, approval-requested, output-available, etc.)

- [ ] **Create `ui/components/chat/tool-call-card.tsx`**
  - Renders tool call with name, arguments, state badge
  - `approval-requested` state → approve/deny buttons (calls `addToolApprovalResponse`)
  - `executing` state → spinner
  - `output-available` → result display
  - `output-error` → error display

- [ ] **Refactor `ui/pages/agent-detail.tsx`**
  - Replace hand-rolled chat (~200 LOC) with `<ChatPanel agentId={agentId} />`
  - Delete manual useState, fetch, renderMarkdown
  - Keep Overview tab and Tools tab (unchanged)

### Validation
- Open agent detail → Chat tab → send message
- See streaming tokens appear word-by-word
- Trigger a tool call → see inline tool card with state transitions
- Test tool with `requires_approval` → see approve/deny buttons inline

---

## Transformation Phase 3 — Monitoring + Polish

**Goal**: Monitoring page renders AG-UI events natively. Run replay works. Docs updated.

### Tasks

- [ ] **Refactor `ui/pages/monitoring.tsx`**
  - Render AG-UI event types with type-specific UI
  - RUN_STARTED → header, TEXT_MESSAGE → text, TOOL_CALL → cards, STEP → thinking, RUN_FINISHED → completion badge + usage
  - Color coding by event category

- [ ] **Add run replay**
  - `GET /api/runs/:id/replay` endpoint (reads events from DB, streams as SSE)
  - Monitoring page "Replay" button on completed runs
  - Uses `useChat()` with custom `stream()` adapter for replay

- [ ] **Update docs**
  - README.md quick-start with `useChat()` + PocketAgents example
  - Verify AGENTS.md, PRD.md, DESIGN_GUIDELINES.md are consistent

- [ ] **DB migration**
  - Apply events table simplification (if not done in Phase 1)
  - Apply conversations table creation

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
