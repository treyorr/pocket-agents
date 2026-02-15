# Contributing to PocketAgents

Thanks for contributing. This project is Bun-first infrastructure for Vercel AI SDK apps, so changes should preserve that contract.

## Before You Start

1. Read the architecture and product docs in this order:
   - `DESIGN_GUIDELINES.md` (if present)
   - `PRD.md`
   - `IMPLEMENTATION_PLAN.md` (if present)
2. Open an issue before large changes so maintainers can confirm scope.
3. Keep changes focused. One feature/fix per pull request.

## Local Setup

```bash
bun install
bun run dev
```

Useful commands:

```bash
bunx biome check .
bun run typecheck
bun run test
bun run build
```

## Development Rules

- Runtime must stay Bun-only (`Bun.serve`, `Bun.file`, `Bun.spawn`).
- Do not reimplement Vercel AI SDK behavior already provided by `streamText()`, `useChat()`, or `toDataStreamResponse()`.
- Use TypeScript everywhere. Avoid `any` unless strictly necessary and documented.
- Keep modules small and single-purpose.
- Update docs when behavior or APIs change.

## Pull Request Expectations

- PR title should be clear and scoped.
- Include why the change is needed and how it was tested.
- Add or update tests for behavior changes.
- Keep CI green (tests, build).
- If user-facing behavior changes, include before/after notes.

## Commit Messages

Conventional Commits are recommended and used for changelog quality:

- `feat:` new functionality
- `fix:` bug fixes
- `docs:` documentation-only updates
- `refactor:` non-behavioral refactor
- `test:` test updates
- `chore:` maintenance

## Code Review Standards

Review focuses on:

- correctness and regressions
- architecture contract compliance
- security and data safety
- test coverage of changed behavior
- readability and maintainability

## Reporting Security Issues

Do not open public issues for vulnerabilities.

Use GitHub Security Advisories (preferred) or follow `SECURITY.md`.
