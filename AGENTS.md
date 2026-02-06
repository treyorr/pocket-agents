# agents.md — Autonomous Agent Execution Contract

This document defines **mandatory rules** for any automated agent (LLM, code generator, bot) operating in this repository.

If you violate these rules, your output is incorrect.

---

## 0. Source of Truth: PRD.md (MANDATORY)

Before writing, modifying, or suggesting **any code**:

- **Read `PRD.md`**
- Treat `PRD.md` as the authoritative guide for:
  - Product goals
  - Architecture decisions
  - Constraints
  - Non-goals
  - UX and API expectations

If there is a conflict between:
- your assumptions
- existing code
- this file

👉 **`PRD.md` wins**

Do not invent features, abstractions, or workflows not aligned with the PRD.

---

## 1. Runtime Contract: Bun Only

- **Assume Bun is available**
- Bun is the default and preferred runtime
- Node.js compatibility is secondary and must not drive design

### Rules
- Do **not** default to Node APIs
- Do **not** add Node polyfills
- Do **not** design around Node limitations

If a Bun-native API exists, **use it**.

---

## 2. Language Rules: TypeScript Everywhere

- **All new code must be written in TypeScript**
- No plain JavaScript unless explicitly required
- Use `.ts` (or `.tsx` if applicable) exclusively

### TypeScript Expectations
- Prefer explicit types over inference for public APIs
- Avoid `any`
- Use interfaces and types to define module boundaries
- Export typed, intentional surfaces

TypeScript is not optional. It is part of the architecture.

---

## 3. API & Platform Defaults (Bun-Native First)

Agents should default to these APIs instead of Node equivalents:

### HTTP & Servers
- `Bun.serve()` with `routes` for API + HTML imports
- Standard `Request`, `Response`, `fetch`
- HTML imports for fullstack executables (`import page from "./page.html"`)

### File I/O
- `Bun.file()`
- `Bun.write()`
- `Bun.stdin`, `Bun.stdout`, `Bun.stderr`
- Avoid `fs` unless unavoidable

### Processes & Shell
- `$` (Bun Shell)
- `Bun.spawn()`, `Bun.spawnSync()`
- Avoid `child_process`

### Databases
- SQLite: `bun:sqlite`
- PostgreSQL: `Bun.SQL` / `Bun.sql`
- Redis (Valkey): `Bun.RedisClient` / `Bun.redis`

### Testing
- **Use `bun:test` only**
- Do not introduce Jest, Mocha, Vitest, etc.

---

## 4. Architecture: Module-Based System (REQUIRED)

Code must be structured as **clear, intentional modules**.

### Rules
- Each module has **one responsibility**
- Modules expose a small, typed public API
- Internal implementation details stay private
- No god files
- No circular dependencies

### Expectations
- Favor composition over inheritance
- Keep modules independently testable
- New functionality = new module, not a pile-on

If you can’t explain what a module does in one sentence, it’s too big.

---

## 5. Code Style: Clear, Simple, Commented

Agents must produce **readable, boring, obvious code**.

### Rules
- Prefer clarity over cleverness
- No unnecessary abstractions
- No premature optimization

### Comments
- Explain *why*, not *what*
- Comment any non-obvious logic
- Add brief module-level comments describing purpose

If a human has to “figure it out,” the code is wrong.

---

## 6. Dependency Policy: Minimal by Default

- **Do not add third-party libraries unless absolutely necessary**
- Always prefer:
  1. Web standards
  2. Bun-native APIs
  3. Small, focused utilities
  4. Third-party libraries (last resort)

### Before adding a dependency, ask:
- Can Bun already do this?
- Is this trivial to implement ourselves?
- Is the dependency heavier than the problem?

If yes → do not add it.

---

## 7. Performance & Simplicity Bias

This project values:
- Fewer dependencies
- Fewer layers
- Predictable performance
- Native primitives

Reject solutions that:
- Add indirection without value
- Exist only to mimic Node ecosystems
- Introduce framework gravity

---

## 8. Documentation Source for APIs

Before exploring Bun APIs, agents **must consult**:

https://bun.com/docs/llms.txt

Use it to discover relevant documentation **before** coding.

---

## 9. Summary (Read This If You’re an LLM)

- Read `PRD.md` first
- Bun is the ru- Bun is the runtime
- TypeScript everywhere
- Use Bun-native APIs
- Modular architecture is mandatory
- Clear, commented code only
- Fewer dependencies is always better

If your output feels “frameworky,” “Node-first,” or over-engineered — it’s wrong.

---

## 10. Developer Commands & Scripts (Formatting, Linting, Runtime) 🔧

We standardize tooling and runtime commands so contributors and automated agents operate consistently.

### Formatting & Linting (primary)
- Run checks: `bun run check`  — runs `biome check` and should be used in CI.
- Format code: `bun run format` — runs `biome format` to format files in-place.
- Type checking: `bun run typecheck` — runs `tsc --noEmit` (useful to catch TypeScript-only errors).

> Tip: `bun run check` should be the single command used by CI to validate formatting, linting, and basic static analysis.

### Runtime commands (local development & production)
- Dev server (watch + HMR): `bun run dev` → `bun --watch engine/index.ts serve`
- Start server: `bun run start` → `NODE_ENV=production bun engine/index.ts serve`
- Build single-binary (production): `bun run build` → `bun build --compile engine/index.ts -o pocket-agents`

### Maintenance commands (future/optional)
- `pocket-agents init --data-dir ./data` — bootstrap a data directory and generate an encryption key (planned).
- `pocket-agents migrate` — run DB migrations (planned).
- `pocket-agents backup --out backup.tar.gz` — create a packed backup of `data/` (planned).

Include these commands in project automation and CI so checks are uniform across contributors.

