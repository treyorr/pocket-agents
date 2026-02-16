# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Open-source readiness baseline: contribution policy, code of conduct, security policy, governance, support docs, issue/PR templates, CI workflow, and tagged release workflow.
- GitHub release binary download instructions in docs (README + release playbook).

### Changed

- Documentation updated for AI SDK v6 / `@ai-sdk/react` v3 semantics:
  - `toUIMessageStreamResponse()` replaces legacy `toDataStreamResponse()`
  - `useChat` examples now use `DefaultChatTransport` + `sendMessage`
  - terminology aligned around UI message streaming and `UIMessage`/`ModelMessage` types

## [0.1.0] - 2026-02-15

### Added

- Initial public release of PocketAgents as a Bun-first, single-binary runtime for Vercel AI SDK infrastructure.
