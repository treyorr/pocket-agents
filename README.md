# PocketAgents

Single-binary backend for Vercel AI SDK applications.

PocketAgents gives you agent infrastructure you can run anywhere in one file: model and provider-key management, tools, knowledge (RAG), monitoring, and auth.

## Why Use PocketAgents

- Download one binary and run immediately
- Works with existing `@ai-sdk/react` clients
- Built-in web console for agents, tools, models, and keys
- Durable runs and event timelines for debugging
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

macOS (Apple Silicon, arm64):

```bash
curl -fL -o pocket-agents \
  https://github.com/treyorr/pocket-agents/releases/latest/download/pocket-agents-darwin-arm64
chmod +x pocket-agents
```

macOS (Intel, x64):

```bash
curl -fL -o pocket-agents \
  https://github.com/treyorr/pocket-agents/releases/latest/download/pocket-agents-darwin-x64
chmod +x pocket-agents
```

Windows x64 (PowerShell):

```powershell
curl.exe -fL -o pocket-agents.exe `
  https://github.com/treyorr/pocket-agents/releases/latest/download/pocket-agents-windows-x64.exe
.\pocket-agents.exe serve --data-dir .\pa_data --port 4631
```

If your platform/architecture differs, choose the matching asset from the release page: `linux-x64`, `darwin-x64`, `darwin-arm64`, `windows-x64.exe`.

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
- Track runs with event timelines and status

## API Endpoints

Streaming:

- `POST /api/agents/:id/chat`
- `POST /api/agents/:id/runs`

Management:

- `/api/agents`
- `/api/models`
- `/api/provider-keys`
- `/api/tools`
- `/api/collections`
- `/api/runs`
- `/api/admin/api-keys`
- `/api/files`
- `/api/stats`
- `/api/events`

Auth bootstrap/session:

- `/api/auth/init`
- `/api/auth/setup`
- `/api/auth/login`
- `/api/auth/me`

Notes:

- Agent-scoped client keys can access agent chat/run endpoints and run details for their allowed agents.
- Admin auth is required for admin resources (models, provider keys, tools, collections, platform stats, API key management).

## Future Enhancements

- Run replay endpoint and replay UI
- Richer run analytics and drill-down views
- Extended tool observability and approval workflows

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
