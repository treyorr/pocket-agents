# PocketAgents → TanStack AI Runtime: Transformation Plan

**Date**: February 10, 2026
**Goal**: PocketAgents becomes a clean infrastructure runtime for TanStack AI — not a competing framework.

---

## 1. The Simplification

The core architectural insight: **TanStack AI already handles the hard parts** (agentic loop, streaming, tool execution, approval flow, message state, UI hooks). PocketAgents was reimplementing several of these. The transformation removes that duplication.

### What TanStack AI `chat()` already does

```
User Input → chat({ adapter, messages, tools, stream: true })
               │
               ├── Calls LLM
               ├── Detects tool calls → executes server tools automatically
               ├── Detects needsApproval → emits approval-requested state
               ├── Loops (agentLoopStrategy: maxIterations(N))
               ├── Emits AG-UI events as AsyncIterable<AGUIEvent>
               └── Returns when LLM produces final text (or errors)
```

**What PocketAgents was doing manually** that `chat()` already does:
- The LLM ↔ tool calling loop in `executor.ts` (180+ LOC)
- Tool call tracking via `ToolCallTracker` class
- Max iteration limiting (custom `while` loop)
- Message assembly and conversation state

### What PocketAgents actually needs to own

```
Request → Resolve Agent (DB) → Build tools from DB → Inject RAG → chat() → SSE Response
                                                                      │
                                                               Log events to DB
                                                               (for monitoring)
```

That's it. Agent resolution, tool bridge, RAG injection, event logging. Everything else is TanStack AI.

---

## 2. Current → Target Mapping

### 2.1 What Stays (Infrastructure Value)

| Feature | Role | Changes |
|---|---|---|
| **libsql database** | Persistence for agents, models, secrets, tools, collections, runs, events | Add `conversations` table |
| **Secrets encryption** (AES-256) | Secure credential store | None |
| **Auth** (admin/client keys) | API protection | Pass via `fetchServerSentEvents()` headers |
| **RAG pipeline** (chunk → embed → store → search) | Knowledge base | Add passive injection before `chat()` |
| **Tool registry + HTTP proxy** | Managed tool gateway with secrets injection | None — already uses `toolDefinition().server()` |
| **Monitoring/events** | Observability | Store raw AG-UI events (no translation) |
| **Single binary** | Distribution | None |

### 2.2 What Changes

| Current | Target |
|---|---|
| `runAgentChat({ stream: false })` → JSON response | `chat({ stream: true })` → `toServerSentEventsResponse()` → SSE |
| Custom `executor.ts` LLM↔tool loop (180 LOC) | **Delete.** `chat()` with `agentLoopStrategy: maxIterations(N)` handles this |
| `ToolCallTracker` class | **Delete.** AG-UI stream events include tool call metadata |
| `ChatResponse` / `ChatMessage` custom types | **Delete.** Use TanStack AI `ModelMessage` and `UIMessage` types |
| Hand-rolled chat UI (useState + fetch + manual messages) | `useChat()` from `@tanstack/ai-react` |
| Custom event types (`llm_call`, `tool_call`, `tool_result`) | Store AG-UI events directly (`TEXT_MESSAGE_*`, `TOOL_CALL_*`, etc.) |
| Custom HITL endpoints (`/runs/:id/approve`) | Client-driven via `addToolApprovalResponse()` for streaming; server-side for async runs |

### 2.3 What Gets Deleted

| File/Code | Why |
|---|---|
| `ToolCallTracker` class in `runtime/tools.ts` | AG-UI events carry tool call data |
| LLM↔tool `while` loop in `executor.ts` | `chat()` + `agentLoopStrategy` handles this |
| `ChatResponse` type | Replaced by AG-UI stream |
| `renderMarkdown()` in agent-detail.tsx | `useChat()` returns `UIMessage` with typed `parts` |
| Manual message `useState` in agent-detail.tsx | `useChat()` manages message state |
| ~200 LOC chat UI code in agent-detail.tsx | Replaced by `<ChatPanel>` using `useChat()` |

---

## 3. Revised Architecture

### 3.1 The Full Picture

```
┌──────────────────────────────────────────────────────────────────┐
│                      PocketAgents Binary                          │
│                                                                   │
│  ┌─────────────────────┐     ┌─────────────────────────────────┐ │
│  │  Admin Console (SPA) │     │  External TanStack AI Clients   │ │
│  │                      │     │                                 │ │
│  │  useChat({           │     │  useChat({                      │ │
│  │    connection:        │     │    connection:                  │ │
│  │      fetchSSE(url, { │     │      fetchSSE(url, {            │ │
│  │        headers: {     │     │        headers: {               │ │
│  │          Authorization│     │          Authorization          │ │
│  │        }              │     │        }                        │ │
│  │      })               │     │      })                         │ │
│  │  })                   │     │  })                             │ │
│  └─────────┬─────────────┘     └──────────────┬──────────────────┘ │
│            │                                   │                   │
│  ┌─────────▼───────────────────────────────────▼─────────────────┐ │
│  │                   Bun.serve() HTTP Layer                       │ │
│  │                                                               │ │
│  │  POST /api/agents/:id/chat           ← AG-UI SSE stream      │ │
│  │  POST /api/agents/:id/runs           ← AG-UI SSE + DB log    │ │
│  │  GET  /api/runs/:id/events           ← replay from DB        │ │
│  │                                                               │ │
│  │  CRUD: /api/agents, /models, /secrets, /tools, /collections   │ │
│  │  Auth: /api/admin/keys, /api/client-keys                      │ │
│  └─────────┬─────────────────────────────────────────────────────┘ │
│            │                                                       │
│  ┌─────────▼─────────────────────────────────────────────────────┐ │
│  │              Agent Resolution + chat() Pipeline                │ │
│  │                                                               │ │
│  │  1. resolveAgent(id)                                          │ │
│  │     → AgentRow → ModelRow → decrypt Secret → API key          │ │
│  │     → ToolRow[] → toolDefinition().server() array             │ │
│  │     → CollectionRow → passive RAG context                     │ │
│  │                                                               │ │
│  │  2. chat({                                                    │ │
│  │       adapter: resolveAdapter(model),                         │ │
│  │       messages: [...ragContext, ...userMessages],              │ │
│  │       tools: serverTools,                                     │ │
│  │       systemPrompts: [agent.system_prompt],                   │ │
│  │       agentLoopStrategy: maxIterations(agent.max_iterations), │ │
│  │       stream: true,                                           │ │
│  │     })                                                        │ │
│  │     → AsyncIterable<AGUIEvent>                                │ │
│  │                                                               │ │
│  │  3. toServerSentEventsResponse(stream)                        │ │
│  │     → Response (text/event-stream)                            │ │
│  └─────────┬─────────────────────────────────────────────────────┘ │
│            │                                                       │
│  ┌─────────▼─────────────────────────────────────────────────────┐ │
│  │                   Infrastructure (libsql)                      │ │
│  │                                                               │ │
│  │  agents │ models │ secrets │ tools │ agent_tools                │ │
│  │  collections │ memory_items │ memory_vectors │ files            │ │
│  │  runs │ events │ run_callbacks │ api_keys │ conversations       │ │
│  └───────────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────┘
```

### 3.2 Streaming Chat Endpoint

The chat handler becomes ~40 lines. This is the entire server-side streaming implementation:

```ts
// engine/api/chat.ts
import { chat, toServerSentEventsResponse, maxIterations } from "@tanstack/ai";

export async function handleChat(req: Request, params: { id: string }): Promise<Response> {
  const body = await req.json();

  // 1. Resolve everything from DB
  const resolved = await resolveAgent(params.id);
  //  → { adapter, systemPrompts, tools, ragContext, agentConfig }

  // 2. Build final messages (RAG context injected via systemPrompts)
  const systemPrompts = [
    ...(resolved.ragContext ? [resolved.ragContext] : []),
    ...(resolved.systemPrompts ?? []),
  ];

  // 3. Stream via TanStack AI — it handles the agentic loop, tool execution, everything
  const stream = chat({
    adapter: resolved.adapter,
    messages: body.messages,
    tools: resolved.tools.length > 0 ? resolved.tools : undefined,
    systemPrompts: systemPrompts.length > 0 ? systemPrompts : undefined,
    agentLoopStrategy: maxIterations(resolved.agentConfig.max_iterations ?? 10),
    stream: true,
  });

  // 4. Return AG-UI SSE — compatible with any useChat() client
  return toServerSentEventsResponse(stream);
}
```

**What `chat()` does internally** (we no longer need to implement):
- Calls the LLM via the adapter
- If LLM returns tool calls → executes server tools automatically
- If a tool has `needsApproval: true` → emits approval-requested state in the stream
- Loops up to `maxIterations` times
- Emits all AG-UI events: `RUN_STARTED`, `TEXT_MESSAGE_*`, `TOOL_CALL_*`, `RUN_FINISHED`

### 3.3 Durable Run Endpoint (Stream + Persist)

For production runs that need logging, the pattern is: intercept the stream, log each event, then forward to client.

```ts
// engine/api/runs.ts
import { chat, toServerSentEventsResponse, maxIterations } from "@tanstack/ai";

export async function handleRun(req: Request, params: { id: string }): Promise<Response> {
  const body = await req.json();
  const resolved = await resolveAgent(params.id);

  // Create run record
  const runId = await RunService.create(params.id, body.input);
  await RunService.updateStatus(runId, "running");

  // Get the raw AG-UI stream
  const rawStream = chat({
    adapter: resolved.adapter,
    messages: [{ role: "user", content: body.input.message }],
    tools: resolved.tools.length > 0 ? resolved.tools : undefined,
    systemPrompts: resolved.systemPrompts,
    agentLoopStrategy: maxIterations(resolved.agentConfig.max_iterations ?? 10),
    stream: true,
  });

  // Intercept: log each event to DB, then forward to client
  const loggedStream = logAndForward(rawStream, runId);

  return toServerSentEventsResponse(loggedStream);
}

// Async generator that tees AG-UI events to the events table
async function* logAndForward(
  stream: AsyncIterable<AGUIEvent>,
  runId: string,
): AsyncIterable<AGUIEvent> {
  const buffer: AGUIEvent[] = [];

  try {
    for await (const event of stream) {
      buffer.push(event);

      // Batch flush every 10 events or on significant events
      if (buffer.length >= 10 || isSignificantEvent(event)) {
        await flushEvents(runId, buffer.splice(0));
      }

      yield event; // Forward to client
    }

    // Flush remaining
    if (buffer.length > 0) await flushEvents(runId, buffer.splice(0));
    await RunService.updateStatus(runId, "completed");
    await fireCallbackIfNeeded(runId);

  } catch (error) {
    if (buffer.length > 0) await flushEvents(runId, buffer.splice(0));
    await RunService.updateStatus(runId, "failed", { error: String(error) });
    await fireCallbackIfNeeded(runId);
    throw error;
  }
}

function isSignificantEvent(event: AGUIEvent): boolean {
  return ["RUN_STARTED", "RUN_FINISHED", "RUN_ERROR", "TOOL_CALL_END"].includes(event.type);
}

async function flushEvents(runId: string, events: AGUIEvent[]): Promise<void> {
  await db.batch(
    events.map(e => ({
      sql: "INSERT INTO events (run_id, type, payload_json, created_at) VALUES (?, ?, ?, ?)",
      args: [runId, e.type, JSON.stringify(e), e.timestamp],
    }))
  );
}
```

**Key insight**: The `events` table stores raw AG-UI events. No translation. The monitoring page renders AG-UI events directly. Stream replay = read events from DB, send them as SSE.

### 3.4 HITL: Two Modes

TanStack AI's tool approval works at the **client level** via `addToolApprovalResponse()`. This creates two approval modes:

**Mode 1: Streaming chat (client-driven approval)**
The client (console or external app) is connected via SSE. When a tool needs approval:
1. AG-UI stream emits a `TOOL_CALL_END` event with state `approval-requested`
2. `useChat()` surfaces this in the `UIMessage.parts` array
3. Client renders approve/deny UI
4. Client calls `addToolApprovalResponse({ id, approved: true/false })`
5. This sends the response back through the connection
6. `chat()` continues or cancels the tool

```tsx
// Console UI — approval is inline in the chat
function MessageParts({ parts, addToolApprovalResponse }) {
  return parts.map(part => {
    if (part.type === "tool-call" && part.state === "approval-requested") {
      return (
        <ToolApprovalCard
          toolName={part.name}
          args={JSON.parse(part.arguments)}
          onApprove={() => addToolApprovalResponse({ id: part.approval.id, approved: true })}
          onDeny={() => addToolApprovalResponse({ id: part.approval.id, approved: false })}
        />
      );
    }
    if (part.type === "text") return <Markdown>{part.content}</Markdown>;
    if (part.type === "tool-call") return <ToolCallCard part={part} />;
    if (part.type === "thinking") return <ThinkingIndicator content={part.content} />;
  });
}
```

**Mode 2: Async runs (server-driven approval)**
For runs triggered via API without an active client, we keep the existing server-side approval:
1. Run detects a `needsApproval` tool → pauses
2. Admin reviews in monitoring page
3. `POST /api/runs/:id/approve` resumes

This is a PocketAgents-specific addition on top of TanStack AI — infrastructure for async workflows.

### 3.5 Agent Resolution (Shared Pipeline)

Both chat and run endpoints share the same resolution logic:

```ts
// engine/runtime/resolve.ts
import { chat, maxIterations, toolDefinition, type JSONSchema } from "@tanstack/ai";

interface ResolvedAgent {
  adapter: ChatAdapter;
  systemPrompts: string[];
  tools: ServerTool[];
  ragContext: string | null;
  agentConfig: AgentConfig;
}

export async function resolveAgent(agentId: string): Promise<ResolvedAgent> {
  // 1. Load agent from DB
  const agent = await AgentService.getById(agentId);
  if (!agent) throw new Error(`Agent not found: ${agentId}`);

  // 2. Resolve model + API key
  const model = await ModelService.getById(agent.chat_model_id);
  if (!model) throw new Error(`Model not found: ${agent.chat_model_id}`);

  let apiKey: string | undefined;
  if (model.secret_id) {
    apiKey = await SecretService.getDecryptedValue(model.secret_id) ?? undefined;
  }

  // 3. Build adapter
  const adapter = resolveAdapter(model.provider, model.name, apiKey, model.config_json);

  // 4. Build server tools from DB
  const toolRows = await ToolService.listForAgent(agentId);
  const tools = toolRows.map(row => rowToServerTool(row, agent.knowledge_collection_id));

  // 5. Build RAG context (passive injection)
  const ragContext = await buildRagContext(agent);

  // 6. Parse agent config
  const agentConfig = agent.config_json ? JSON.parse(agent.config_json) : {};

  return {
    adapter,
    systemPrompts: agentConfig.system_prompt ? [agentConfig.system_prompt] : [],
    tools,
    ragContext,
    agentConfig,
  };
}
```

### 3.6 Tool Bridge (Unchanged)

The tool bridge already works correctly. DB rows → `toolDefinition().server()`:

```ts
// engine/runtime/tools.ts (simplified — remove ToolCallTracker)
function rowToServerTool(row: ToolRow, collectionId?: string) {
  const inputSchema: JSONSchema = JSON.parse(row.parameters_json);

  const def = toolDefinition({
    name: row.name,
    description: row.description,
    inputSchema,
    needsApproval: row.requires_approval === 1,
  });

  if (row.type === "http") {
    return def.server(async (args) => executeHttpTool(row, args));
  }

  return def.server(async (args) => executeInternalTool(row, args, collectionId));
}
```

`executeHttpTool` and `executeInternalTool` stay exactly as they are — they're infrastructure code, not framework code.

### 3.7 Monitoring: Raw AG-UI Events

The events table stores AG-UI events directly. The monitoring page renders them with type-appropriate UI:

```
AG-UI Event Type        → UI Rendering
─────────────────────────────────────────
RUN_STARTED             → "Run started" header with run ID
TEXT_MESSAGE_START       → Assistant message begins
TEXT_MESSAGE_CONTENT     → Streaming text (accumulated)
TEXT_MESSAGE_END         → Final message display
TOOL_CALL_START          → Tool name + "executing..." badge
TOOL_CALL_ARGS           → Arguments preview (streaming JSON)
TOOL_CALL_END            → Tool result card (success/error)
STEP_STARTED             → "Thinking..." collapsible
STEP_FINISHED            → Thinking content revealed
RUN_FINISHED             → "Completed" badge + token usage stats
RUN_ERROR                → Error card with details
```

**Stream replay**: Read events from DB, pipe them as SSE to reconstruct the exact stream a client saw. The monitoring page can "replay" any run.

```ts
// GET /api/runs/:id/replay → SSE stream of stored events
export async function replayRun(req: Request, params: { id: string }): Promise<Response> {
  const events = await EventService.listForRun(params.id);

  const stream = new ReadableStream({
    start(controller) {
      for (const event of events) {
        const payload = JSON.parse(event.payload_json);
        controller.enqueue(`data: ${JSON.stringify(payload)}\n\n`);
      }
      controller.enqueue("data: [DONE]\n\n");
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
    },
  });
}
```

The monitoring page can use `useChat()` with a custom `stream()` adapter to replay runs — getting the exact same UI (streaming text, tool calls, thinking) as the live session.

### 3.8 UI: useChat() + Message Parts

TanStack AI's `useChat()` returns `UIMessage[]` where each message has typed `parts`:

```ts
interface UIMessage {
  id: string;
  role: "user" | "assistant" | "system";
  parts: (TextPart | ThinkingPart | ToolCallPart)[];
}
```

The console renders parts based on type:

```tsx
// ui/components/chat/message-parts.tsx
function MessageParts({ message, addToolApprovalResponse }) {
  return message.parts.map((part, i) => {
    switch (part.type) {
      case "text":
        return <Markdown key={i}>{part.content}</Markdown>;

      case "thinking":
        return <ThinkingBlock key={i} content={part.content} />;

      case "tool-call":
        return (
          <ToolCallCard
            key={i}
            name={part.name}
            args={part.arguments}
            state={part.state}       // "executing" | "output-available" | "approval-requested" | etc.
            output={part.output}
            approval={part.approval}
            onApprove={addToolApprovalResponse}
          />
        );
    }
  });
}
```

**Tool call states flow naturally** through the UI:
- `input-streaming` → Show tool name + "building arguments..."
- `executing` → Show tool name + args + spinner
- `approval-requested` → Show tool name + args + Approve/Deny buttons
- `output-available` → Show tool name + args + result
- `output-error` → Show tool name + args + error message

No custom state management needed. `useChat()` handles all of this.

### 3.9 Connection Adapter with Auth

External clients pass API keys via the connection adapter:

```tsx
// External TanStack AI app connecting to PocketAgents
import { useChat } from "@tanstack/ai-react";
import { fetchServerSentEvents } from "@tanstack/ai";

function MyChat() {
  const { messages, sendMessage } = useChat({
    connection: fetchServerSentEvents(
      "https://my-pocket-agents.com/api/agents/agent_123/chat",
      { headers: { Authorization: "Bearer pk_client_abc123" } }
    ),
  });
  // ...
}
```

The admin console uses the same pattern:
```tsx
// ui/components/chat/chat-panel.tsx
function ChatPanel({ agentId }: { agentId: string }) {
  const { messages, sendMessage, addToolApprovalResponse, isLoading } = useChat({
    connection: fetchServerSentEvents(`/api/agents/${agentId}/chat`),
    // No auth header needed in dev mode; admin key injected in prod
  });
  // ...
}
```

---

## 4. libsql Schema Changes

### 4.1 Events Table (Simplified)

The events table becomes a raw AG-UI event log. Remove the `level` column — AG-UI events don't have severity levels. The `type` column stores AG-UI event type strings directly.

```sql
-- Events: raw AG-UI event log
events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  type TEXT NOT NULL,             -- AG-UI event type: RUN_STARTED, TEXT_MESSAGE_CONTENT, TOOL_CALL_START, etc.
  payload_json TEXT NOT NULL,     -- Full serialized AGUIEvent object
  created_at INTEGER NOT NULL     -- event.timestamp from AG-UI
);

CREATE INDEX idx_events_run_id ON events(run_id, id ASC);
```

### 4.2 Conversations Table (New)

For multi-turn chat persistence in the console:

```sql
conversations (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  title TEXT,                     -- auto-generated from first user message
  messages_json TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX idx_conversations_agent ON conversations(agent_id, updated_at DESC);
```

### 4.3 Everything Else Stays

`agents`, `models`, `secrets`, `tools`, `agent_tools`, `collections`, `memory_items`, `memory_vectors`, `files`, `runs`, `run_callbacks`, `api_keys` — all unchanged.

---

## 5. Files Deleted / Simplified

| File | Current Size | Action | Reason |
|---|---|---|---|
| `engine/runtime/executor.ts` | 18K (608 LOC) | **Replace** with ~60 LOC `logAndForward()` generator | `chat()` handles the agentic loop |
| `ToolCallTracker` in `engine/runtime/tools.ts` | ~50 LOC | **Delete** | AG-UI events carry tool metadata |
| `ChatResponse` type in `engine/shared/types.ts` | ~20 LOC | **Delete** | Replaced by AG-UI stream |
| `ChatMessage` type in `engine/shared/types.ts` | ~10 LOC | **Delete** | Use TanStack AI `ModelMessage` |
| Chat UI in `ui/pages/agent-detail.tsx` | ~200 LOC | **Replace** with `<ChatPanel>` (~40 LOC) | `useChat()` handles everything |
| `renderMarkdown()` in agent-detail.tsx | ~30 LOC | **Delete** | Message parts are typed; use standard markdown component |

**Net effect**: ~350 LOC deleted, ~100 LOC added. The codebase gets smaller and the behavior gets better (streaming, typed messages, native tool states).

---

## 6. Three-Phase Migration

### Phase 1: Streaming Server + Simplified Executor

**Goal**: `/api/agents/:id/chat` returns AG-UI SSE. The executor becomes a stream interceptor.

| File | Action |
|---|---|
| `engine/api/chat.ts` | Rewrite: `chat({ stream: true })` → `toServerSentEventsResponse()` |
| `engine/runtime/resolve.ts` | Create: shared `resolveAgent()` pipeline |
| `engine/agent-engine.ts` | Simplify: keep `resolveAdapter()`, delete `runAgentChat()` wrapper |
| `engine/runtime/executor.ts` | Replace 600 LOC with `logAndForward()` async generator (~60 LOC) |
| `engine/runtime/tools.ts` | Delete `ToolCallTracker`. Keep `rowToServerTool()`, `buildAgentTools()` |
| `engine/shared/types.ts` | Delete `ChatResponse`, `ChatMessage`. Import from `@tanstack/ai` |
| `engine/server/routes.ts` | Update chat + runs route handlers |
| `engine/api/rag.ts` | Create: `buildRagContext()` — passive RAG injection |
| `package.json` | Add `@tanstack/ai-react` |

**Validation**: `curl -N -X POST /api/agents/:id/chat` → see SSE events stream.

### Phase 2: Console Chat → useChat()

**Goal**: Admin console uses `@tanstack/ai-react` for chat. Streaming tokens, tool call cards, approval inline.

| File | Action |
|---|---|
| `ui/components/chat/chat-panel.tsx` | Create: `useChat()` + `fetchServerSentEvents()` wrapper |
| `ui/components/chat/message-parts.tsx` | Create: Renders `UIMessage.parts` (text, thinking, tool-call) |
| `ui/components/chat/tool-call-card.tsx` | Create: Tool call states (executing, approval-requested, output-available) |
| `ui/pages/agent-detail.tsx` | Refactor: replace ~200 LOC hand-rolled chat with `<ChatPanel>` |

**Validation**: Open agent detail → Chat tab → send message → see streaming tokens + tool calls.

### Phase 3: Monitoring + Polish

**Goal**: Monitoring page renders AG-UI events. Run replay via stored events.

| File | Action |
|---|---|
| `ui/pages/monitoring.tsx` | Refactor: render AG-UI event types with type-appropriate UI |
| `engine/server/routes.ts` | Add `GET /api/runs/:id/replay` → SSE from stored events |
| `engine/db/index.ts` | Migration: `conversations` table, events table simplification |
| Docs (PRD, AGENTS, README) | Update to reflect TanStack AI runtime identity |

---

## 7. Risk Assessment

| Risk | Impact | Mitigation |
|---|---|---|
| `toServerSentEventsResponse()` in Bun | High | Test first. Fallback: manual `ReadableStream` with SSE formatting (10 LOC) |
| `needsApproval` tools + streaming | Medium | Test with a simple approval tool. TanStack AI handles this natively. |
| React 19 + `@tanstack/ai-react` | Low | Already on React 19; TanStack targets modern React |
| Existing API consumers breaking | Medium | Default to `stream: true`. Add `Accept: application/json` header check for legacy JSON fallback. |

---

## 8. What This Removes from the Backlog

These items from `IMPLEMENTATION_PLAN.md` are resolved by the transformation:

- ~~Streaming chat (v2 backlog)~~ → **Phase 1** (it's just `stream: true`)
- ~~Passive RAG injection~~ → **Phase 1** (`buildRagContext()` before `chat()`)
- ~~Tool health metrics~~ → **Phase 3** (aggregate from stored AG-UI `TOOL_CALL_END` events)
- ~~Agent versions/metrics~~ → Query `events` table (already has per-run data)
