# Implementation Plan & Milestones
## Pocket Agents — 2–3 Month Execution Plan

This document tracks **execution goals**, **milestones**, and **current status**. It is the single place for TODOs and sequencing.

---

## Current Status (as of Feb 8, 2026)

**Foundation complete:**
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

**In progress:**
- [ ] PocketBase-style authentication (admin key + client key scoping)
- [ ] Collections + memory tables (schema + service layer)
- [ ] Runs (durable run tracking + event timeline)
- [ ] Tools registry + attachment
- [ ] Tool Playground (test any tool in isolation)
- [ ] RAG Search Tester (validate retrieval quality)
- [ ] Human-in-the-Loop approval workflow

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

- [ ] collections, memory_items tables + FKs
- [ ] sqlite-vec integration + memory_vectors table
- [ ] Embedding client (model-aware)
- [ ] POST /api/collections → creates with embedding model
- [ ] POST /api/files (multipart) → ingestion pipeline (chunk → embed → store)
- [ ] POST /api/collections/:id/search → RAG search endpoint
- [ ] Agent config UI (system prompt, temperature, etc.)
- [ ] Collections UI (list + drag-and-drop upload)
- [ ] **RAG Search Tester UI** — query input → top-k results with similarity scores
- [ ] Embedding engine selector in Settings page

**Key validation:** Before wiring collections to agents, users can test
retrieval quality in isolation. If search is bad, the agent will be bad.

---

## Milestone 3 — Runs + Tools + HITL (2–3 weeks)
**Goal:** Durable runs + tool execution + **testable tools** + **human oversight**.

### Tool Registry & Playground
- [ ] runs table + run state machine (including `awaiting_approval` status)
- [ ] Tool registry (tools, agent_tools) with `type` = http | local_script | internal | mcp
- [ ] HTTP tool executor (fetch + secrets injection)
- [ ] Local script executor (Bun.spawn + path-based tools)
- [ ] POST /api/tools/:id/test → **Tool Playground** (execute in isolation)
- [ ] Tool Playground UI — auto-generated form from JSON Schema, raw response viewer
- [ ] Built-in internal tools (search_memory, list_files, list_tools, run_script)

### Human-in-the-Loop (HITL)
- [ ] `requires_approval` flag on tools table
- [ ] Run pause logic: detect flag → set status `awaiting_approval` → serialize pending call
- [ ] POST /api/runs/:id/approve + /reject endpoints
- [ ] Approval Queue UI — badge count, tool args review, approve/reject buttons

### Observability
- [ ] Run timeline events (LLM call, tool call, memory search, approval events)
- [ ] Runs list + timeline UI (with HITL states in timeline)
- [ ] Agent detail: attach/detach tools + "Requires Approval" toggle

---

## Milestone 4 — Security + Production Polish (1–2 weeks)
**Goal:** Admin-only agent creation (PocketBase-style) + API key scoping.

### Authentication Architecture (PocketBase Model)
**Philosophy:** Admins manage system; clients run agents.

- [ ] Admin key → full dashboard access (create/edit/delete agents, models, tools, secrets)
- [ ] Admin key → create/revoke API keys (admin or client scoped)
- [ ] Client key (scoped) → run agents only (specific agent_ids)
- [ ] Dev mode (no --admin-key) → all routes unprotected (testing only)
- [ ] Prod mode (--admin-key set) → strict authentication + key scoping

### Implementation Steps
- [ ] api_keys table migration (add `key_type` = admin|client, `scope_json`)
- [ ] POST /api/admin/keys → generate admin key (with raw key shown once)
- [ ] POST /api/client-keys → generate client key with agent scope restriction
- [ ] Bun.serve middleware: extract + validate key from Authorization header
- [ ] Apply key checks to protected routes (POST /api/agents, /api/admin/*)
- [ ] Client key enforcement: restrict GET /api/agents/:id/runs to scoped agents
- [ ] Settings UI: API key management (list, create, revoke, copy-on-create)

### Production Hardening
- [ ] Rate limiting (per-key), input validation, error boundaries
- [ ] Multi-platform builds (Linux/macOS/Windows)
- [ ] README + quickstart + demo + auth examples
- [ ] Performance testing (1k runs, 10k vectors)
- [ ] Basic metrics dashboard on home page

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

### Recommended Development Order
The order below prioritizes **security + testability**: verify auth works,
then build operations on top of authenticated foundation.

1. **PocketBase-style auth** — admin key, client key generation, route protection
2. **Collections + memory schema** — tables, FKs, sqlite-vec setup
3. **Ingestion pipeline** — chunk → embed → store (Bun.file + embedding client)
4. **RAG Search Tester** — `/api/collections/:id/search` + UI (validate retrieval *before* agent wiring)
5. **Tool registry + Playground** — tools table + `/api/tools/:id/test` + auto-form UI
6. **Runs table + state machine** — including `awaiting_approval` status from day one
7. **HITL approval flow** — `requires_approval` flag → pause → approve/reject
8. **Wire chat/runs to tools + memory** — full agent loop with observability

### Why This Order
- **Auth first:** Build all subsequent features on top of authenticated foundation (admin/client separation).
- **RAG before chat:** If retrieval is bad, the agent will be bad. Test search first.
- **Tool playground before runs:** Verify webhook/script logic in isolation before agents call tools.
- **HITL in state machine:** Retrofitting approval states is painful; bake it in from the start.
