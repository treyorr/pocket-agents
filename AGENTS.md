# agents.md — Autonomous Agent Execution Contract (v3)

This document defines **mandatory rules** for any automated agent (LLM, code generator, bot) operating in this repository.

**Violation of these rules produces incorrect output.**

***

## 0. SOURCE OF TRUTH HIERARCHY

```
DESIGN_GUIDELINES.md > PRD.md > IMPLEMENTATION_PLAN.md > TRANSFORMATION_PLAN.md > agents.md > existing code > your assumptions
```

**Before writing, modifying, or suggesting ANY code:**

1. **Read `DESIGN_GUIDELINES.md`** — Architecture rules + TanStack AI contract
2. **Read `PRD.md`** — Product specification
3. **Read `IMPLEMENTATION_PLAN.md`** — Technical roadmap + current status
4. **Read `TRANSFORMATION_PLAN.md`** — Migration plan (current → target)
5. **Cross-reference the TanStack AI docs in `ai-docs/`** — Authoritative API reference

**Rules:**
- Do **NOT** reimplement functionality that TanStack AI provides (see Section 2)
- Do **NOT** invent custom streaming protocols (use AG-UI via `toServerSentEventsResponse()`)
- Do **NOT** create custom message types (use TanStack AI `ModelMessage` and `UIMessage`)
- Do **NOT** build custom LLM↔tool loops (use `chat()` with `agentLoopStrategy`)
- Cite specific doc sections when referencing requirements

**If conflict exists:** Quote the exact text and stop.

***

## 1. RUNTIME CONTRACT: Bun-Only Architecture

**Bun is the exclusive runtime.** Node.js compatibility is explicitly deprioritized.

### Mandatory Rules
```
✅ Use: Bun.serve(), Bun.file(), Bun.spawn()
✅ Use: @libsql/client (local file mode, async API)
❌ Never: Node fs, child_process, Express, Fastify, bun:sqlite
✅ Default: bun --watch engine/index.ts serve
❌ Never: npm start, nodemon, ts-node
```

***

## 2. TANSTACK AI CONTRACT (Critical)

PocketAgents is **infrastructure for TanStack AI**, not a competing framework.

### What TanStack AI Owns (NEVER Reimplement)
```
chat()                          — Agentic loop (LLM ↔ tool execution ↔ streaming)
agentLoopStrategy               — maxIterations(N), controls the tool calling loop
toolDefinition().server()       — Server tool definitions with JSON Schema
toServerSentEventsResponse()    — SSE response from AsyncIterable<AGUIEvent>
useChat()                       — React hook: message state, streaming, tool approval
fetchServerSentEvents()         — SSE connection adapter (with auth headers)
addToolApprovalResponse()       — Client-side tool approval/denial
UIMessage.parts                 — Typed message parts (text, thinking, tool-call)
ToolCallPart.state              — Tool call lifecycle states
ModelMessage                    — Server-side message format
AG-UI event types               — RUN_STARTED, TEXT_MESSAGE_*, TOOL_CALL_*, etc.
```

### What PocketAgents Owns
```
resolveAgent()                  — DB lookup: agent → model → secret → tools → RAG
Tool HTTP proxy                 — executeHttpTool() with secrets injection
Tool internal handlers          — search_memory, list_tools, list_collections
RAG pipeline                    — chunk → embed → store → search → inject
Event logging                   — Store raw AG-UI events to events table
Auth middleware                 — Admin/client key validation
CRUD API routes                 — agents, models, secrets, tools, collections
Admin console                   — React SPA using useChat() + TanStack Query
Single binary                   — bun build --compile
```

### The Chat Pipeline (Entire Server-Side Streaming)
```ts
const resolved = await resolveAgent(agentId);     // 1. Resolve from DB
const stream = chat({ adapter, messages, tools }); // 2. TanStack AI does everything
return toServerSentEventsResponse(stream);          // 3. Return SSE
```

Any code that reimplements what `chat()` already does is **wrong**.

***

## 3. LANGUAGE: TypeScript Everywhere (Strict)

**All code must be TypeScript.** `.js` files are prohibited.

### Type Requirements
```
✅ Explicit types for public APIs
✅ Use TanStack AI types: ModelMessage, UIMessage, AGUIEvent, ToolCallPart
✅ Interfaces for module boundaries
✅ No `any` unless documented exception (TanStack AI adapter casts)
❌ Custom ChatMessage / ChatResponse types (use TanStack AI's)
❌ Implicit `any` → wrong
```

### File Structure
```
engine/
├── index.ts              # Single entrypoint (bun build --compile target)
├── agent-engine.ts       # resolveAdapter() — provider adapter factory
├── config.ts             # CLI flags → runtime config
├── api/                  # Service modules (CRUD + business logic)
│   ├── agents.ts
│   ├── chat.ts           # handleChat() — resolveAgent + chat() + toSSE
│   ├── collections.ts
│   ├── keys.ts
│   ├── models.ts
│   ├── runs.ts           # handleRun() — logAndForward() async generator
│   ├── secrets.ts
│   └── tools.ts
├── server/
│   ├── routes.ts         # Bun.serve route handlers
│   ├── auth.ts           # Auth middleware
│   └── helpers.ts        # Response helpers
├── runtime/
│   ├── resolve.ts        # resolveAgent() — shared resolution pipeline
│   ├── tools.ts          # rowToServerTool() — DB → toolDefinition().server()
│   ├── rag.ts            # buildRagContext() — passive RAG injection
│   ├── embeddings.ts     # Embedding client
│   └── ingestion.ts      # Document chunking pipeline
├── db/
│   └── index.ts          # libsql connection + migrations
├── shared/
│   └── types.ts          # DB row types (AgentRow, ModelRow, ToolRow, etc.)
└── utils/
    ├── logger.ts
    ├── crypto.ts
    ├── secrets.ts
    └── validation.ts     # JSON Schema validation for tool args
```

***

## 4. DEPENDENCY POLICY: Approved Only

### Approved
```
@tanstack/ai, @tanstack/ai-react, @tanstack/ai-*    (AI runtime + UI)
@tanstack/react-query, @tanstack/react-router         (UI data + routing)
@libsql/client                                         (database)
React + radix-ui + shadcn/ui + tailwind                (console UI)
```

### Prohibited
```
ORMs (Drizzle, Prisma), test frameworks (Vitest), CSS frameworks (Chakra),
state managers (Zustand, Jotai), HTTP clients (axios), bun:sqlite
```

***

## 5. AG-UI PROTOCOL (Streaming Contract)

All chat/run endpoints MUST return AG-UI SSE via `toServerSentEventsResponse()`.

### Event Types (from TanStack AI docs)
```
RUN_STARTED             — Run begins (runId, timestamp)
TEXT_MESSAGE_START       — Assistant message begins (messageId, role)
TEXT_MESSAGE_CONTENT     — Token chunk (messageId, delta, content)
TEXT_MESSAGE_END         — Message complete (messageId)
TOOL_CALL_START          — Tool invocation begins (toolCallId, toolName)
TOOL_CALL_ARGS           — Arguments streaming (toolCallId, delta, args)
TOOL_CALL_END            — Tool result (toolCallId, result)
STEP_STARTED             — Thinking begins (stepId)
STEP_FINISHED            — Thinking content (stepId, content)
RUN_FINISHED             — Complete (finishReason, usage)
RUN_ERROR                — Failed (error)
```

### SSE Wire Format
```
data: {JSON_ENCODED_AGUI_EVENT}\n\n
...
data: [DONE]\n\n
```

### Endpoint Contract
```
POST /api/agents/:id/chat  → Content-Type: text/event-stream (ephemeral)
POST /api/agents/:id/runs  → Content-Type: text/event-stream (durable + logged)
GET  /api/runs/:id/replay  → Content-Type: text/event-stream (replay from DB)
```

***

## 6. MONITORING: Events = Raw AG-UI

The `events` table stores serialized AG-UI events. No translation layer.

```sql
events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  type TEXT NOT NULL,           -- AG-UI event type string
  payload_json TEXT NOT NULL,   -- Full AGUIEvent JSON
  created_at INTEGER NOT NULL   -- event.timestamp
);
```

Metrics are derived from event queries:
```
Tool success rate    → COUNT TOOL_CALL_END where result IS NOT NULL
Token usage          → SUM from RUN_FINISHED.usage
Agent success rate   → COUNT RUN_FINISHED / (COUNT RUN_FINISHED + COUNT RUN_ERROR)
```

***

## 7. UI CONTRACT

### Chat = useChat() from @tanstack/ai-react
```tsx
const { messages, sendMessage, addToolApprovalResponse, isLoading } = useChat({
  connection: fetchServerSentEvents(`/api/agents/${agentId}/chat`),
});
```

### Messages = UIMessage.parts
```tsx
message.parts.map(part => {
  if (part.type === "text") → <Markdown>{part.content}</Markdown>
  if (part.type === "thinking") → <ThinkingBlock>{part.content}</ThinkingBlock>
  if (part.type === "tool-call") → <ToolCallCard part={part} />
})
```

### CRUD = TanStack Query hooks (unchanged)
```tsx
useQuery({ queryKey: ["agents"], queryFn: fetchAgents })
```

### NEVER do:
```
❌ useState for chat messages (useChat manages state)
❌ Manual fetch to chat endpoints (fetchServerSentEvents handles SSE)
❌ Custom streaming parsers (useChat parses AG-UI events)
❌ Custom tool call state tracking (ToolCallPart.state is authoritative)
```

***

## 8. TOOL EXECUTION CONTRACT

### Bridge: DB → TanStack AI Server Tool
```ts
toolDefinition({
  name: row.name,
  description: row.description,
  inputSchema: JSON.parse(row.parameters_json),
  needsApproval: row.requires_approval === 1,
}).server(async (args) => executeHttpTool(row, args))
```

### Schema Validation Before HTTP Execution
```ts
const error = validateToolArgs(args, schema);
if (error) return { error: `Schema validation failed: ${error}` };
// Only THEN call external URL
```

### HITL Approval
- **Streaming**: TanStack AI native (`addToolApprovalResponse()`)
- **Async runs**: Server-side (`POST /api/runs/:id/approve`)

***

## 9. EXECUTABLE REQUIREMENTS

```
✅ Single file: bun build --compile engine/index.ts → pocket-agents
✅ Startup: <2s cold start
✅ Size: <100MB
✅ Data: --data-dir → runtime.db + ./data/files/
✅ Ports: --port 4631 (default)
```

***

## 10. DEVELOPER WORKFLOW

```
Dev:    bun run dev          # bun --watch engine/index.ts serve
Check:  bun run check        # biome check --write
Format: bun run format       # biome format --write
Types:  bun run typecheck    # tsc --noEmit
Build:  bun run build        # bun build --compile → pocket-agents
Start:  bun run start        # production mode
```

***

## 11. STYLE GUIDE

```
✅ 2-space indent, semicolons, explicit returns
✅ Named functions for public APIs
✅ Comments explain WHY, not WHAT
✅ JSDoc for public module exports
✅ Max 400 LOC per file
✅ Single responsibility per module
❌ "utils.ts" catch-all files
❌ God files (routes.ts is the exception — route mappings are inherently flat)
```

***

## SUMMARY (For LLMs)

```
1. DESIGN_GUIDELINES.md = architecture authority
2. TanStack AI chat() + toServerSentEventsResponse() = streaming contract
3. PocketAgents = resolveAgent() + infrastructure (DB, RAG, auth, tools, monitoring)
4. NEVER reimplement: agentic loop, message state, streaming format, tool approval
5. Events table = raw AG-UI events (no translation)
6. UI chat = useChat() from @tanstack/ai-react
7. Single binary, Bun-only, TypeScript strict
```

**Wrong output reimplements what TanStack AI already provides.**
