# PocketAgents

Single-binary backend for Vercel AI SDK applications.

PocketAgents gives you agent infrastructure you can run anywhere in one file: model and provider-key management, tools, knowledge (RAG), monitoring, and auth.

## Why Use PocketAgents

- Download one binary and run immediately
- Works with existing `@ai-sdk/react` clients
- Built-in web console for agents, tools, models, and keys
- Durable runs and event replay for debugging
- Production auth model (admin and client keys)
- No external database required

## Get Started

### 1. Download the binary

Get the latest release from GitHub:

- [Latest release](https://github.com/treyorr/pocket-agents/releases/latest)

Linux x64:

```bash
curl -fL -o pocket-agents \
  https://github.com/treyorr/pocket-agents/releases/latest/download/pocket-agents-linux-x64
chmod +x pocket-agents
```

macOS arm64:

```bash
curl -fL -o pocket-agents \
  https://github.com/treyorr/pocket-agents/releases/latest/download/pocket-agents-macos-arm64
chmod +x pocket-agents
```

If your platform/architecture differs, choose the matching asset from the release page.

### 2. Start PocketAgents

```bash
./pocket-agents serve --data-dir ./pa_data --port 4631
```

Open [http://localhost:4631](http://localhost:4631) and complete setup.

### 3. Connect your app

```ts
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";

const { messages, sendMessage, status } = useChat({
  transport: new DefaultChatTransport({
    api: "http://localhost:4631/api/agents/MY_AGENT/chat",
    headers: { Authorization: "Bearer pk_client_xxx" },
  }),
});

sendMessage({ text: "Hello" });
```

## What You Can Do

- Create and configure agents
- Attach HTTP and internal tools
- Add knowledge collections for RAG
- Manage provider keys and model routing
- Track runs with timelines and replay

## API Endpoints

Streaming:

- `POST /api/agents/:id/chat`
- `POST /api/agents/:id/runs`
- `GET /api/runs/:id/replay`

Management:

- `/api/agents`
- `/api/models`
- `/api/provider-keys`
- `/api/tools`
- `/api/collections`
- `/api/runs`
- `/api/admin/keys`
- `/api/client-keys`

## For Developers

Build locally:

```bash
bun install
bun run build
./pocket-agents serve --data-dir ./pa_data --port 4631
```

Development commands:

- `bun run dev`
- `bun run lint`
- `bun run typecheck`
- `bun run test`
- `bun run build`
- `bun run start`

Developer and project docs:

- Product spec: [`PRD.md`](./PRD.md)
- Testing guide: [`TESTING_GUIDE.md`](./TESTING_GUIDE.md)
- Open-source readiness: [`OPEN_SOURCE_READINESS.md`](./OPEN_SOURCE_READINESS.md)
- Contributing: [`CONTRIBUTING.md`](./CONTRIBUTING.md)
- Release process: [`RELEASE.md`](./RELEASE.md)
- Changelog: [`CHANGELOG.md`](./CHANGELOG.md)

Community and governance:

- Code of Conduct: [`CODE_OF_CONDUCT.md`](./CODE_OF_CONDUCT.md)
- Security policy: [`SECURITY.md`](./SECURITY.md)
- Governance: [`GOVERNANCE.md`](./GOVERNANCE.md)
- Support: [`SUPPORT.md`](./SUPPORT.md)

## Security

If you discover a vulnerability, do not open a public issue. Follow [`SECURITY.md`](./SECURITY.md).

## License

MIT. See [`LICENSE`](./LICENSE).
