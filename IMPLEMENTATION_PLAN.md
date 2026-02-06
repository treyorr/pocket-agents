# Implementation Plan & Milestones
## Pocket Agents — 2–3 Month Execution Plan

This document tracks **execution goals**, **milestones**, and **current status**. It is the single place for TODOs and sequencing.

---

## Current Status (as of Feb 6, 2026)

**Foundation complete:**
- [x] Bun.serve() runtime entry with HTML import + SPA fallback
- [x] SQLite + WAL + basic migrations (models, secrets, agents, events)
- [x] Config system (CLI → runtime config)
- [x] Secrets encryption (AES-256)
- [x] Structured logging + JSONL file output
- [x] Health checks (/health, /ready, /api/info)
- [x] Graceful shutdown + WAL checkpoint
- [x] React SPA bootstrapped + TanStack Router
- [x] Models + Secrets CRUD endpoints
- [x] Agents CRUD endpoints
- [x] Ephemeral chat endpoint (/api/agents/:id/chat)

**In progress:**
- [ ] Collections + memory tables (schema + service layer)
- [ ] Runs (durable run tracking + event timeline)
- [ ] Tools registry + attachment

---

## Milestone 1 — Foundation (1–2 weeks)
**Goal:** Single binary server with core API + console scaffold.

- [x] Bun.serve() with typed route handlers
- [x] SQLite + WAL + migration system
- [x] Config system (CLI flags → config.json)
- [x] Secrets encryption (AES-256)
- [x] Structured logging (events table + JSONL)
- [x] Health checks (/health, /ready)
- [x] Graceful shutdown + WAL checkpoint
- [x] React SPA + HTML import + HMR
- [x] bun build --compile → working executable with embedded UI
- [x] Models/Secrets APIs + UI scaffolding

---

## Milestone 2 — Agents + Memory (2–3 weeks)
**Goal:** Durable agents + collections + embeddings.

- [ ] collections, memory_items tables + FKs
- [ ] sqlite-vec integration + memory_vectors table
- [ ] Embedding client (model-aware)
- [ ] POST /api/collections → creates with embedding model
- [ ] POST /api/files (multipart) → ingestion pipeline
- [ ] Agent config UI (system prompt, temperature, etc.)
- [ ] Collections UI (list + basic upload)

---

## Milestone 3 — Runs + Tools (2–3 weeks)
**Goal:** Durable runs + tool execution + full observability.

- [ ] runs table + run state machine
- [ ] Tool registry (tools, agent_tools)
- [ ] HTTP tool executor (fetch + secrets injection)
- [ ] Built-in internal tools (search_memory, list_files, list_tools)
- [ ] Run timeline events (LLM call, tool call, memory search)
- [ ] Runs list + timeline UI
- [ ] Agent detail: attach/detach tools

---

## Milestone 4 — Production Polish (1–2 weeks)
**Goal:** Ready-to-ship single executable.

- [ ] Rate limiting, input validation, error boundaries
- [ ] Multi-platform builds (Linux/macOS/Windows)
- [ ] README + quickstart + demo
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

1. Add collections + memory schema and services
2. Implement basic ingestion pipeline (chunk → embed → store)
3. Add runs table + timeline events
4. Implement tool registry + attachment UI
5. Wire up Runs page to timeline data
