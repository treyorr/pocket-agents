# PocketAgents

Single-binary infrastructure runtime for Vercel AI SDK applications.

PocketAgents provides the backend infrastructure around `streamText()` and `useChat()`: agent configuration, tool gateway, provider key management, RAG, monitoring, and auth. It is not a replacement for Vercel AI SDK.

## What You Get

- Bun-first, TypeScript runtime (`Bun.serve`)
- AI SDK-compatible streaming endpoints (`toUIMessageStreamResponse()`)
- Agent/model/tool/provider-key CRUD APIs
- HTTP tool proxy with schema validation and approval support
- Local RAG pipeline (chunk, embed, retrieve, inject)
- Event logging and run replay from stored run events
- Built-in admin console

## Quick Start (Development)

```bash
bun install
bun run dev
```

Open [http://localhost:4631](http://localhost:4631) and complete first-time setup.

## Install From GitHub Releases

Download the latest binary from:

- [Latest release](https://github.com/treyorr/pocket-agents/releases/latest)

### Linux x64

```bash
curl -fL -o pocket-agents \
  https://github.com/treyorr/pocket-agents/releases/latest/download/pocket-agents-linux-x64
chmod +x pocket-agents
./pocket-agents serve --data-dir ./pa_data --port 4631
```

### macOS arm64

```bash
curl -fL -o pocket-agents \
  https://github.com/treyorr/pocket-agents/releases/latest/download/pocket-agents-macos-arm64
chmod +x pocket-agents
./pocket-agents serve --data-dir ./pa_data --port 4631
```

If your platform/architecture differs, open the release page and choose the matching asset name.

## Quick Start (Build Locally)

```bash
bun install
bun run build
./pocket-agents serve --data-dir ./pa_data --port 4631
```

## Connect from `useChat()`

```tsx
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";

const { messages, sendMessage, status } = useChat({
  transport: new DefaultChatTransport({
    api: "http://localhost:4631/api/agents/MY_AGENT/chat",
    headers: { Authorization: "Bearer pk_client_xxx" },
  }),
});

await sendMessage({ text: "Hello" });
```

## API Surface

Streaming endpoints:

- `POST /api/agents/:id/chat`
- `POST /api/agents/:id/runs`
- `GET /api/runs/:id/replay`

Management endpoints:

- `/api/agents`
- `/api/models`
- `/api/provider-keys`
- `/api/tools`
- `/api/collections`
- `/api/runs`
- `/api/admin/keys`
- `/api/client-keys`

## Development Commands

- `bun run dev`: run server in watch mode
- `bun run lint`: lint and validate formatting
- `bun run typecheck`: TypeScript checks
- `bun run test`: test suite
- `bun run build`: compile single binary
- `bun run start`: production mode

## Documentation

- Product spec: [`PRD.md`](./PRD.md)
- Testing guide: [`TESTING_GUIDE.md`](./TESTING_GUIDE.md)
- Open-source readiness: [`OPEN_SOURCE_READINESS.md`](./OPEN_SOURCE_READINESS.md)
- Contributing: [`CONTRIBUTING.md`](./CONTRIBUTING.md)
- Code of Conduct: [`CODE_OF_CONDUCT.md`](./CODE_OF_CONDUCT.md)
- Security policy: [`SECURITY.md`](./SECURITY.md)
- Governance: [`GOVERNANCE.md`](./GOVERNANCE.md)
- Release process: [`RELEASE.md`](./RELEASE.md)
- Changelog: [`CHANGELOG.md`](./CHANGELOG.md)

## Open Source Project Standards

This repository includes:

- MIT license
- Issue templates and PR template
- CODEOWNERS
- CI workflow (lint, typecheck, tests, build)
- Tag-driven release workflow with binary artifacts

## Security

If you discover a vulnerability, do not open a public issue. Follow [`SECURITY.md`](./SECURITY.md).

## License

MIT. See [`LICENSE`](./LICENSE).
