# agents.md — Autonomous Agent Execution Contract (v2)

This document defines **mandatory rules** for any automated agent (LLM, code generator, bot) operating in this repository.

**Violation of these rules produces incorrect output.**

***

## 0. SOURCE OF TRUTH: PRD.md + IMPLEMENTATION_PLAN.md (MANDATORY)

**Before writing, modifying, or suggesting ANY code:**

1. **Read `PRD.md`** — Authoritative product specification
2. **Read `IMPLEMENTATION_PLAN.md`** — Authoritative technical roadmap
3. **Cross-reference both** — PRD defines WHAT, Implementation Plan defines HOW

**Hierarchy of truth:**
```
PRD.md > IMPLEMENTATION_PLAN.md > agents.md > existing code > your assumptions
```

**Rules:**
- Do **NOT** invent features outside PRD scope
- Do **NOT** suggest alternative architectures from Implementation Plan
- Do **NOT** propose timelines contradicting milestone structure
- Cite specific PRD/Implementation Plan sections when referencing requirements

**If conflict exists:** Quote the exact PRD/Implementation Plan text and stop.

***

## 1. RUNTIME CONTRACT: Bun-Only Architecture

**Bun is the exclusive runtime.** Node.js compatibility is explicitly deprioritized.

### Mandatory Rules
```
✅ Use: Bun.serve(), bun:sqlite, Bun.file(), Bun.spawn()
❌ Never: Node fs, child_process, Express, Fastify
✅ Default: bun --watch engine/index.ts serve
❌ Never: npm start, nodemon, ts-node
```

**Platform targets (from PRD):**
- Linux x64 (primary)
- macOS x64/arm64  
- Windows x64 (stretch)

***

## 2. LANGUAGE: TypeScript Everywhere (Strict)

**All code must be TypeScript.** `.js` files are prohibited.

### Type Requirements
```
✅ Explicit types for public APIs
✅ Interfaces for module boundaries  
✅ No `any` unless documented exception in PRD
✅ Generics only when PRD/Implementation Plan requires
❌ Implicit `any` → wrong
❌ `unknown` → prefer explicit union
```

### File Structure (from IMPLEMENTATION_PLAN.md Milestone 1)
```
engine/
├── index.ts              # Single entrypoint (bun build --compile target)
├── server/               # Elysia app + routes
├── db/                   # SQLite + migrations
├── runtime/              # Agent execution engine
├── models/               # DB schemas + types
└── migrations/           # .sql files
```

***

## 3. BUN-NATIVE APIs FIRST (Mandatory Priority Order)

```
1. Bun-native APIs (bun:sqlite, Bun.serve, Bun.file)
2. Web standards (fetch, Request/Response, URL)
3. PRD-approved libraries (Elysia, TanStack AI/Query)
4. Custom implementation (simple helpers)
5. Third-party (prohibited unless PRD/Implementation Plan)
```

### Database (PRD Section 3)
```
✅ bun:sqlite + sqlite-vec (single runtime.db)
❌ Drizzle, Prisma, external ORMs
✅ Migrations as raw .sql files
```

### HTTP Server (PRD Section 2)
```
✅ Elysia (type-safe routes + Eden client)
❌ Express, Fastify, Hono
✅ Static Svelte/React bundle served by Elysia
```

***

## 4. DEPENDENCY POLICY: PRD-Approved Only

**No new dependencies without PRD/Implementation Plan approval.**

### Approved (from PRD):
```
bun:sqlite, sqlite-vec, Elysia, TanStack AI/Query/Router (internal)
React + shadcn/ui (console only)
zod (tool schemas only)
```

### Prohibited:
```
ORMS (Drizzle, Prisma), testing frameworks (Vitest), CSS frameworks (Chakra), 
state managers (Zustand, Jotai), date libs (date-fns), HTTP clients (axios)
```

**Before suggesting dependency:**
```
1. Cite PRD section justifying it
2. Show Bun-native alternative doesn't exist
3. Prove <50 LOC custom implementation is worse
```

***

## 5. MODULE ARCHITECTURE (Implementation Plan Section 8)

**Every module = 1 responsibility.** No god files.

### Required Module Structure
```
engine/
├── index.ts                 # CLI parsing → server startup
├── config.ts               # CLI flags → runtime config
├── db/
│   ├── index.ts           # Database instance + connection
│   ├── schema.ts          # Table definitions + types
│   └── migrations.ts      # SQL migration runner
├── server/
│   ├── app.ts             # Elysia app constructor
│   └── routes/            # PRD-defined API endpoints
├── runtime/
│   ├── agent.ts           # TanStack AI agent execution
│   ├── tools.ts           # Tool resolution + execution
│   └── llm.ts             # Model/provider adapters
└── ui/                    # Static asset serving
```

### Module Rules
```
✅ Exports: 3-7 typed functions/interfaces max
✅ Size: <400 LOC per file
✅ Single responsibility testable in isolation
❌ Circular dependencies
❌ "utils.ts" catch-all files
```

***

## 6. PUBLIC API SURFACE (PRD Section 4)

**External APIs frozen until PRD update.** No evolution without PRD change.

```
Core endpoints (v1):
POST /api/agents → {agentId}
POST /api/agents/:id/runs → {runId, output}
GET /api/runs/:id → timeline
POST /api/tools → {toolId}
POST /api/agents/:id/tools → attach
```

**Console routes:**
```
/agents, /agents/:id, /runs, /runs/:id, /tools, /collections
```

**No authentication, streaming, pagination in v1** (PRD Section 10).

***

## 7. EXECUTABLE REQUIREMENTS (PRD Section 1.4)

```
✅ Single file: bun build --compile engine/index.ts → agent-runtime
✅ Startup: <2s cold start
✅ Size: <100MB (50MB target)
✅ Data: --data-dir → runtime.db + ./data/files/
✅ Ports: --port 8080 (default)
```

**Dev vs Prod separation:**
```
Dev: bun --watch engine/index.ts serve
Prod: ./agent-runtime serve --data-dir ./data
```

***

## 8. LOGGING & EVENTS (PRD Section 7)

**Primary:** `events` table (append-only timeline)
```
events: run_id, type, level, payload_json, created_at
```

**Secondary:** JSONL files (`./data/logs/app.jsonl`)
```
Server startup, migration runs, unhandled errors
```

**No external logging services** (PRD constraint).

***

## 9. MILESTONE ALIGNMENT (Implementation Plan Section 8)

**Code must target specific milestones.** No v4 features in v1.

```
Milestone 1 COMPLETE → engine/index.ts + basic server + models/secrets tables
Milestone 2 IN PROGRESS → agents + memory + sqlite-vec
Milestone 3 → tools + ingestion
Milestone 4 → UI polish
```

**Tag commits:** `milestone-1`, `milestone-2`, etc.

***

## 10. DEVELOPER WORKFLOW (PRD Section 12)

```
Check: bun run check          # biome + tsc
Format: bun run format        # biome format
Dev: bun run dev              # bun --watch engine/index.ts serve  
Build: bun run build          # bun build --compile → agent-runtime
Start: bun run start          # production mode
```

**CI must run:** `bun run check`

***

## 11. TESTING PHILOSOPHY

**Unit tests:** `bun:test` for pure functions only
**Integration tests:** Manual via console + curl
**E2E tests:** Manual agent runs + file ingestion

**No test frameworks** beyond `bun:test` (dependency policy).

***

## 12. STYLE GUIDE: Boring, Predictable, Readable

```
✅ 2-space indent
✅ 100 char line limit  
✅ Semicolons always
✅ Explicit returns
✅ Named functions over arrows (public APIs)
✅ Comments explain WHY, not WHAT
✅ JSDoc for public module exports
```

**Example module header:**
```ts
/**
 * Agent execution engine - handles LLM tool calling loop
 * Maps PRD agent/tools → TanStack AI chat() execution
 * Logs all steps to events table (PRD Section 7)
 * 
 * @module runtime/agent
 */
```

***

## 13. LLM-SPECIFIC CONSTRAINTS

```
1. Cite PRD/Implementation Plan sections when referencing requirements
2. Quote exact text when there's ambiguity
3. Never suggest features contradicting non-goals (PRD Section 10)
4. Current milestone context only (no v4 features)
5. Bun-native APIs first, always
6. TypeScript-first mental model
```

***

## 14. QUICK REFERENCE CHECKLIST

Before submitting code:
```
☐ PRD.md read + requirements mapped
☐ Implementation Plan milestone targeted  
☐ Bun-native APIs used
☐ TypeScript explicit + typed exports
☐ Module <400 LOC, single responsibility
☐ No new dependencies
☐ Logging to events table + JSONL
☐ Single executable still works
☐ `bun run check` passes
```

***

## SUMMARY (For LLMs)

```
1. PRD.md + IMPLEMENTATION_PLAN.md = absolute authority
2. Bun + TypeScript + Elysia + single executable = sacred
3. Modular architecture, no god files
4. Milestone-driven development (no v4 in v1)
5. Boring, predictable, readable code
6. Cite sources, quote conflicts, stay in scope
```

**Wrong output violates PRD and blocks forward progress.**

***

**Updated `package.json` scripts must match exactly:**
```json
{
  "scripts": {
    "check": "biome check . && bun run typecheck",
    "format": "biome format --write .", 
    "typecheck": "tsc --noEmit",
    "dev": "bun --watch engine/index.ts serve",
    "start": "NODE_ENV=production bun engine/index.ts serve",
    "build": "bun build --compile engine/index.ts -o agent-runtime"
  }
}
```