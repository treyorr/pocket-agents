# PocketAgents Design Guidelines

**Identity**: PocketAgents is a single-binary infrastructure runtime for TanStack AI.
**Rule**: If TanStack AI already does it, don't reimplement it.

---

## 1. What PocketAgents Owns vs What TanStack AI Owns

```
PocketAgents owns:                    TanStack AI owns:
─────────────────                     ──────────────────
Database (libsql)                     chat() — agentic loop + streaming
Agent/model/provider key/tool CRUD      toolDefinition() — schema + execution
RAG pipeline (chunk, embed, search)   toServerSentEventsResponse() — SSE
Auth (admin/client API keys)          useChat() — React message state
Tool HTTP proxy (provider keys injection) fetchServerSentEvents() — SSE client
Event logging + monitoring            UIMessage with typed parts
Single binary distribution            AG-UI protocol (event types)
Admin console (SPA)                   Provider adapters (OpenAI, Anthropic...)
                                      addToolApprovalResponse() — HITL
                                      agentLoopStrategy — iteration control
```

PocketAgents NEVER reimplements:
- The LLM ↔ tool calling loop (use `chat()` with `agentLoopStrategy`)
- Message state management (use `useChat()`)
- Streaming protocol formatting (use `toServerSentEventsResponse()`)
- Tool call tracking (AG-UI events carry this data)
- Tool approval flow (use `needsApproval` + `addToolApprovalResponse()`)

---

## 2. Server Architecture

### 2.1 The Chat Pipeline

Every chat/run request follows the same three steps:

```
1. resolveAgent(id)     → adapter, tools, systemPrompts, ragContext
2. chat({...})          → AsyncIterable<AGUIEvent>
3. toServerSentEventsResponse(stream) → Response
```

That's the entire server-side streaming implementation. `chat()` handles the agentic loop, tool execution, approval pauses, and AG-UI event emission internally.

### 2.2 Agent Resolution

```ts
resolveAgent(agentId) → {
  adapter,        // Provider adapter from model config + decrypted provider key
  systemPrompts,  // Agent's system prompt + passive RAG context
  tools,          // ToolRow[] → toolDefinition().server() array
  agentConfig,    // temperature, max_tokens, max_iterations, etc.
}
```

This runs once per request. Both `/chat` and `/runs` share it. No caching — the DB is local and fast.

### 2.3 Streaming Endpoints

```
POST /api/agents/:id/chat  → AG-UI SSE (ephemeral, no DB logging)
POST /api/agents/:id/runs  → AG-UI SSE + event logging to DB
GET  /api/runs/:id/replay  → SSE replay from stored events
```

All three return `Content-Type: text/event-stream`. All three are consumable by `useChat()` + `fetchServerSentEvents()`.

### 2.4 CRUD Endpoints Stay JSON

```
POST /api/agents       → { agentId }
POST /api/models       → { modelId }
POST /api/tools        → { toolId }
GET  /api/collections  → [...]
DELETE /api/provider-keys/:id → 204
```

Only chat/run endpoints stream. Everything else is simple JSON REST.

### 2.5 Durable Runs: Stream + Persist

For runs that need logging, intercept the AG-UI stream with an async generator:

```ts
async function* logAndForward(stream, runId) {
  for await (const event of stream) {
    await logEvent(runId, event);  // Write to events table
    yield event;                   // Forward to SSE client
  }
}
```

The `events` table stores **raw AG-UI events**. No translation, no custom event types. The monitoring page renders AG-UI events directly.

---

## 3. AG-UI Protocol

### 3.1 Event Types

These are the AG-UI events that `chat()` emits. PocketAgents stores and renders them as-is:

```
RUN_STARTED             runId, timestamp
TEXT_MESSAGE_START       messageId, role
TEXT_MESSAGE_CONTENT     messageId, delta, content (accumulated)
TEXT_MESSAGE_END         messageId
TOOL_CALL_START          toolCallId, toolName
TOOL_CALL_ARGS           toolCallId, delta, args (accumulated JSON)
TOOL_CALL_END            toolCallId, toolName, result
STEP_STARTED             stepId (thinking/reasoning begins)
STEP_FINISHED            stepId, content (thinking content)
RUN_FINISHED             finishReason, usage { promptTokens, completionTokens }
RUN_ERROR                error details
STATE_SNAPSHOT           full state sync
STATE_DELTA              incremental state update
CUSTOM                   extensibility
```

### 3.2 SSE Wire Format

```
data: {"type":"RUN_STARTED","runId":"run_abc","timestamp":1701234567890}\n\n
data: {"type":"TEXT_MESSAGE_START","messageId":"msg_1","role":"assistant"}\n\n
data: {"type":"TEXT_MESSAGE_CONTENT","messageId":"msg_1","delta":"Hello","content":"Hello"}\n\n
data: {"type":"TEXT_MESSAGE_CONTENT","messageId":"msg_1","delta":" world","content":"Hello world"}\n\n
data: {"type":"TEXT_MESSAGE_END","messageId":"msg_1"}\n\n
data: {"type":"RUN_FINISHED","finishReason":"stop","usage":{"promptTokens":10,"completionTokens":5}}\n\n
data: [DONE]\n\n
```

`toServerSentEventsResponse()` produces this format automatically.

### 3.3 Message Types

**Server-side** (what we send to `chat()`):
```ts
interface ModelMessage {
  role: "user" | "assistant" | "system" | "tool";
  content: string | null | ContentPart[];
  toolCallId?: string;     // For tool result messages
  toolCalls?: ToolCall[];  // For assistant messages with tool calls
}
```

**Client-side** (what `useChat()` returns):
```ts
interface UIMessage {
  id: string;
  role: "user" | "assistant" | "system";
  parts: (TextPart | ThinkingPart | ToolCallPart | ToolResultPart)[];
  createdAt?: Date;
}
```

PocketAgents does NOT define its own message types. Use these directly.

---

## 4. Tool System

### 4.1 DB → Server Tool Bridge

```
tools table → ToolRow → toolDefinition({ inputSchema, needsApproval }).server(executeFn)
```

Tools are DB records. The bridge converts them to TanStack AI server tools at request time:

```ts
const def = toolDefinition({
  name: row.name,
  description: row.description,
  inputSchema: JSON.parse(row.parameters_json),  // JSON Schema
  needsApproval: row.requires_approval === 1,
});

return def.server(async (args) => executeHttpTool(row, args));
```

### 4.2 Two Tool Types

- **HTTP**: PocketAgents proxies the request. Injects provider keys into headers. Interpolates URL params. Validates args against JSON Schema before calling external URLs.
- **Internal**: Built-in handlers (`search_memory`, `list_tools`, `list_collections`). Same schema validation.

### 4.3 Tool Approval (HITL)

**Streaming chat** (client present): TanStack AI handles it natively.
1. `chat()` encounters a tool with `needsApproval: true`
2. AG-UI stream emits tool call with `state: "approval-requested"`
3. `useChat()` surfaces it in `UIMessage.parts` as a `ToolCallPart`
4. Client calls `addToolApprovalResponse({ id, approved })`
5. `chat()` continues or cancels

**Async runs** (no client): PocketAgents handles it server-side.
1. Stream interceptor detects approval-requested event
2. Run status → `awaiting_approval`
3. Admin reviews in monitoring page
4. `POST /api/runs/:id/approve` resumes execution

### 4.4 Tool Call States

TanStack AI tracks these states automatically via `ToolCallPart.state`:

```
awaiting-input      → LLM deciding
input-streaming     → Arguments streaming in
input-complete      → Arguments ready
approval-requested  → Waiting for human (needsApproval: true)
approval-responded  → Human approved/denied
executing           → Tool function running
output-available    → Result returned
output-error        → Tool failed
cancelled           → Human denied
```

The console renders appropriate UI for each state. No custom state management.

---

## 5. Monitoring + Events

### 5.1 Events are Raw AG-UI

The `events` table stores the exact AG-UI events from the stream. No translation layer.

```sql
events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  type TEXT NOT NULL,          -- AG-UI event type string
  payload_json TEXT NOT NULL,  -- Full serialized AGUIEvent
  created_at INTEGER NOT NULL  -- event.timestamp
);
```

### 5.2 Monitoring Page Renders AG-UI Events

```
RUN_STARTED        → Header with run ID + timestamp
TEXT_MESSAGE_*     → Accumulated text display
TOOL_CALL_START    → Tool name badge + "executing..."
TOOL_CALL_ARGS     → Arguments preview
TOOL_CALL_END      → Result card (success/error + duration)
STEP_*             → Thinking/reasoning collapsible
RUN_FINISHED       → Completion badge + token usage
RUN_ERROR          → Error details card
```

### 5.3 Stream Replay

Any run can be replayed by reading events from DB and streaming them as SSE:

```
GET /api/runs/:id/replay → SSE of stored AG-UI events
```

The monitoring page can use `useChat()` with a custom `stream()` adapter to replay runs with the same UI as live sessions.

### 5.4 Metrics from Events

Tool health, agent success rates, and latency metrics are computed from stored AG-UI events:

```sql
-- Tool success rate (from TOOL_CALL_END events)
SELECT
  json_extract(payload_json, '$.toolName') as tool,
  COUNT(*) as calls,
  SUM(CASE WHEN json_extract(payload_json, '$.result') IS NOT NULL THEN 1 ELSE 0 END) as successes
FROM events WHERE type = 'TOOL_CALL_END'
GROUP BY tool;

-- Token usage (from RUN_FINISHED events)
SELECT
  SUM(json_extract(payload_json, '$.usage.promptTokens')) as total_prompt,
  SUM(json_extract(payload_json, '$.usage.completionTokens')) as total_completion
FROM events WHERE type = 'RUN_FINISHED';
```

No separate metrics tables needed. The events table IS the metrics source.

---

## 6. UI Architecture

### 6.1 Chat = useChat()

```tsx
import { useChat } from "@tanstack/ai-react";
import { fetchServerSentEvents } from "@tanstack/ai";

function ChatPanel({ agentId }) {
  const {
    messages,                  // UIMessage[]
    sendMessage,               // (content: string) => Promise<void>
    addToolApprovalResponse,   // ({ id, approved }) => Promise<void>
    isLoading,                 // boolean
    stop,                      // () => void
    clear,                     // () => void
  } = useChat({
    connection: fetchServerSentEvents(`/api/agents/${agentId}/chat`),
  });

  return (
    <div>
      <MessageList messages={messages} onApprove={addToolApprovalResponse} />
      <ChatInput onSend={sendMessage} disabled={isLoading} />
    </div>
  );
}
```

### 6.2 Messages = UIMessage.parts

Each message has typed parts. Render based on type:

```tsx
function MessageParts({ message, onApprove }) {
  return message.parts.map((part, i) => {
    switch (part.type) {
      case "text":
        return <Markdown key={i}>{part.content}</Markdown>;
      case "thinking":
        return <ThinkingBlock key={i}>{part.content}</ThinkingBlock>;
      case "tool-call":
        return <ToolCallCard key={i} part={part} onApprove={onApprove} />;
    }
  });
}
```

### 6.3 CRUD = TanStack Query

UI Framework:   React SPA + TanStack Router + TanStack Query
UI Components:  Ant Design (Dark Theme, Compact Mode)
All non-chat data uses TanStack Query hooks (unchanged from current):

```tsx
const { data: agents } = useQuery({ queryKey: ["agents"], queryFn: fetchAgents });
const { mutate: createAgent } = useMutation({ mutationFn: postAgent });
```

### 6.4 Auth in Connections

External clients pass API keys via `fetchServerSentEvents` headers:

```tsx
fetchServerSentEvents(url, {
  headers: { Authorization: `Bearer ${apiKey}` }
})
```

The connection adapter also supports dynamic values (functions):

```tsx
fetchServerSentEvents(
  () => `/api/agents/${agentId}/chat`,
  () => ({ headers: { Authorization: `Bearer ${getToken()}` } })
)
```

---

## 7. RAG Pipeline

### 7.1 Passive RAG (Default)

When an agent has `knowledge_collection_id`, PocketAgents injects relevant context before calling `chat()`:

```
User message → embed query → search collection → top-k chunks → system prompt prefix
```

This happens in `resolveAgent()`. The LLM sees context without tool calls.

### 7.2 Active RAG (Opt-In)

The `search_memory` tool is auto-attached when a collection is linked. The LLM can explicitly search during multi-turn conversations.

### 7.3 Storage

- Embeddings: Float32Array → BLOB in `memory_vectors` table
- Search: JS-side cosine similarity (no native vector extension)
- Single-binary constraint: no external vector DB

---

## 8. Database (libsql)

### 8.1 Rules

- **Async API only**: `db.execute()`, `db.batch()`, never synchronous calls
- **WAL mode**: enabled on startup, checkpointed on shutdown
- **Batch writes for streaming**: collect AG-UI events, flush via `db.batch()`
- **Migrations**: sequential on startup, never drop columns

### 8.2 Schema Conventions

```
id TEXT PRIMARY KEY          — UUIDs generated server-side
created_at INTEGER           — Unix timestamp in milliseconds
*_json TEXT                  — JSON-serialized complex fields
REFERENCES ... ON DELETE CASCADE
embedding BLOB              — Float32Array serialized
```

### 8.3 Backup

```
PRAGMA wal_checkpoint(TRUNCATE)  → then copy runtime.db
GET /api/admin/backup            → admin endpoint for download
```

---

## 9. Auth

- **Dev mode** (no `--admin-key`): all routes open
- **Prod mode** (`--admin-key` set): strict enforcement
  - Admin key → full CRUD access
  - Client key → scoped to specific `agent_ids`
- **Chat auth**: `Authorization: Bearer <key>` header, validated in middleware
- **Provider Keys**: AES-256 encrypted at rest, decrypted only for tool execution, never exposed via API

---

## 10. Single Binary

```
bun build --compile engine/index.ts → pocket-agents
```

Contains: Bun runtime + engine + React SPA assets. No external services required.

**Data directory** (`--data-dir`):
```
runtime.db          — libsql database
files/              — uploaded documents
logs/               — JSONL application logs
.encryption_key     — auto-generated AES-256 key
```

---

## 11. Code Quality

- **TypeScript strict**: no `any` except documented TanStack AI adapter casts
- **Max 400 LOC per file**, single responsibility
- **No catch-all utils files** — use specific names (`validation.ts`, `provider-keys.ts`)
- **Bun-native APIs first**, web standards second, approved deps third
- **2-space indent, semicolons, explicit returns, named functions**
- **Comments explain WHY**, JSDoc for public module exports

### Approved Dependencies

```
@tanstack/ai, @tanstack/ai-react, @tanstack/ai-*    AI runtime + UI
@tanstack/react-query, @tanstack/react-router         UI data + routing
@libsql/client                                         Database
@tanstack/react-query, @tanstack/react-router         UI data + routing
@libsql/client                                         Database
antd, @ant-design/icons                                UI components
```

---

## Summary

```
PocketAgents = resolveAgent() + chat() + toServerSentEventsResponse()
             + libsql infrastructure
             + admin console (useChat)
             + event logging (raw AG-UI → events table)
```

Three functions for the streaming pipeline.
One database for everything else.
One binary to ship it.
