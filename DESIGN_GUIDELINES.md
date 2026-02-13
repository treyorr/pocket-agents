# PocketAgents Design Guidelines

**Identity**: PocketAgents is a single-binary infrastructure runtime for Vercel AI SDK.
**Rule**: If Vercel AI SDK already does it, don't reimplement it.

---

## 1. What PocketAgents Owns vs What TanStack AI Owns

```
PocketAgents owns:                    Vercel AI SDK owns:
─────────────────                     ──────────────────
Database (libsql)                     streamText() — agentic loop + streaming
Agent/model/provider key/tool CRUD      tool definitions — schema + execution
RAG pipeline (chunk, embed, search)   toDataStreamResponse() — Data Stream
Auth (admin/client API keys)          useChat() — React message state
Tool HTTP proxy (provider keys injection) AI SDK Data Stream protocol (wire format)
Event logging + monitoring            CoreMessage/Message with typed parts
Single binary distribution            Provider adapters (OpenAI, Anthropic...)
Admin console (SPA)                   addToolResult() — HITL
```

PocketAgents NEVER reimplements:
- The LLM ↔ tool calling loop (use `streamText()`)
- Message state management (use `useChat()`)
- Streaming protocol formatting (use `toDataStreamResponse()`)
- Tool call tracking (Data Stream events carry this data)
- Tool approval flow (use `ai/react` hooks)

---

## 2. Server Architecture

### 2.1 The Chat Pipeline

Every chat/run request follows the same three steps:

```
1. resolveAgent(id)     → model, tools, systemPrompts, ragContext
2. streamText({...})    → AI SDK Result
3. result.toDataStreamResponse() → Response
```

That's the entire server-side streaming implementation. `streamText()` handles the agentic loop, tool execution, and Data Stream formatting internally.

### 2.2 Agent Resolution

```ts
resolveAgent(agentId) → {
  model,          // Model provider from model config + decrypted provider key
  systemPrompts,  // Agent's system prompt + passive RAG context
  tools,          // ToolRow[] → AI SDK tool definition array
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

For runs that need logging, intercept the Data Stream with an async generator:

```ts
async function* logAndForward(stream, runId) {
  for await (const event of stream) {
    await logEvent(runId, event);  // Write to events table
    yield event;                   // Forward to client
  }
}
```

The `events` table stores **raw Data Stream events**. No translation, no custom event types.

---

## 3. AI SDK Data Stream Protocol

### 3.1 Wire Format

```
0: "Hello"\n
1: " world"\n
d: {"finishReason":"stop","usage":{"promptTokens":10,"completionTokens":5}}\n
```

### 3.2 Message Types

**Server-side** (what we send to `streamText()`):
```ts
interface CoreMessage {
  role: "user" | "assistant" | "system" | "tool";
  content: string | ContentPart[];
}
```

**Client-side** (what `useChat()` manages):
```ts
interface Message {
  id: string;
  role: "user" | "assistant" | "system" | "data";
  content: string;
  toolInvocations?: ToolInvocation[];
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

Tools are DB records. The bridge converts them to AI SDK tool definitions at request time:

```ts
const tool = {
  description: row.description,
  parameters: JSON.parse(row.parameters_json),  // JSON Schema
  execute: async (args) => executeHttpTool(row, args),
};
```

### 4.2 Two Tool Types

- **HTTP**: PocketAgents proxies the request. Injects provider keys into headers. Interpolates URL params. Validates args against JSON Schema before calling external URLs.
- **Internal**: Built-in handlers (`search_memory`, `list_tools`, `list_collections`). Same schema validation.

### 4.3 Tool Approval (HITL)

**Streaming chat** (client present): AI SDK handles it natively.
1. `streamText()` encounters a tool without `execute` (or with interactive flag)
2. Data Stream emits tool call
3. `useChat()` surfaces it in `toolInvocations`
4. Client calls `addToolResult({ toolCallId, result })` after user action
5. AI SDK continues or cancels

**Async runs** (no client): PocketAgents handles it server-side.
1. Tool execution pause detected
2. Run status → `awaiting_approval`
3. Admin reviews in monitoring page
4. `POST /api/runs/:id/approve` resumes execution

### 4.4 Tool Call States

AI SDK tracks tool states automatically via `ToolInvocation`:

```
call                → Tool invoked, waiting for execution/result
result              → Tool has returned a value
```

The console renders appropriate UI for each state. No custom state management.

---

## 5. Monitoring + Events

### 5.1 Events are Raw Data Stream

The `events` table stores the exact Data Stream events. No translation layer. Metrics are derived from these events.

### 5.2 Monitoring Page Renders Data Stream

The monitoring page renders the conversation and tool calls directly from the stored Data Stream events.

### 5.3 Stream Replay

Any run can be replayed by reading events from DB and streaming them as a data stream.

```
GET /api/runs/:id/replay → Data Stream of stored events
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
import { useChat } from "ai/react";

function ChatPanel({ agentId }) {
  const {
    messages,                  // Message[]
    input,                     // string
    handleInputChange,         // (e: ChangeEvent) => void
    handleSubmit,              // (e: FormEvent) => void
    isLoading,                 // boolean
    stop,                      // () => void
    setMessages,               // (messages: Message[]) => void
  } = useChat({
    api: `/api/agents/${agentId}/chat`,
  });

  return (
    <div>
      <MessageList messages={messages} />
      <ChatInput input={input} onChange={handleInputChange} onSubmit={handleSubmit} disabled={isLoading} />
    </div>
  );
}
```

### 6.2 Message Components

Each message contains content and optional tool invocations (if role is assistant).

```tsx
function MessageBubble({ message }) {
  return (
    <div>
      <Markdown>{message.content}</Markdown>
      {message.toolInvocations?.map(toolInv => (
        <ToolCallCard key={toolInv.toolCallId} toolInvocation={toolInv} />
      ))}
    </div>
  );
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

Clients pass API keys via headers:

```tsx
const { messages } = useChat({
  api: url,
  headers: { Authorization: `Bearer ${apiKey}` }
});
```

---

## 7. RAG Pipeline

### 7.1 Passive RAG (Default)

When an agent has `knowledge_collection_id`, PocketAgents injects relevant context before calling `streamText()`:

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
- **Batch writes for streaming**: collect events, flush via `db.batch()`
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

### Approved Dependencies

```
ai, ai/react                                         AI SDK Core + React
@tanstack/react-query, @tanstack/react-router         UI data + routing
@libsql/client                                         Database
antd, @ant-design/icons                                UI components
```

---

## Summary

```
PocketAgents = resolveAgent() + streamText() + toDataStreamResponse()
             + libsql infrastructure
             + admin console (useChat)
             + event logging (raw Data Stream → events table)
```

Three functions for the streaming pipeline.
One database for everything else.
One binary to ship it.
