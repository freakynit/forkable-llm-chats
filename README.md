# Forkable Chats

A local-first LLM chat app where every conversation is a tree, explored on an
infinite canvas. Messages are cards connected into branches: continue from any
card, edit-and-resend, regenerate, or compare models — every alternative stays
navigable and the whole tree is saved in a local SQLite database.

## Features

- **Branching canvas** — fork from any message, edit-and-resend, regenerate,
  cycle sibling branches, delete subtrees, resize/minimize cards, pan/zoom,
  and fit the whole tree.
- **Any OpenAI-compatible provider** — base URL + API key, live `/models`
  discovery, custom model ids, and per-model reasoning/effort control.
- **MCP tools** — configure stdio or HTTP/SSE MCP servers as an `mcpServers`
  JSON block; a per-chat picker toggles servers per conversation. Includes an
  agent loop with tool execution and a demo server in `scripts/`.
- **Local persistence** — conversations live in `data/conversations.sqlite`;
  settings, providers, keys, and MCP config stay in browser localStorage.
- **Import / export** — multi-chat JSON backup/restore (with or without tool
  calls), plus standalone or split browseable HTML exports.
- **Chat essentials** — streaming markdown, code highlighting, KaTeX math,
  global search, branch outline, dark/light/system themes, retries on
  429/5xx/network errors, parallel replies across branches and chats.

## Quick start

Requires Node.js 20+.

```bash
npm install
npm run dev          # server :3001 + Vite client :5173
```

Production-style single process:

```bash
npm run build        # builds client to client/dist
npm start            # server on :3001, serves the built client
```

Open <http://localhost:5173> (dev) or <http://localhost:3001> (prod), then go
to **Settings → Models**: enter an OpenAI-compatible base URL (e.g.
`https://api.openai.com/v1`) and API key, click **Connect & fetch models**, and
pick a default model.

### Scripts

| Command         | Purpose                                          |
| --------------- | ------------------------------------------------ |
| `npm run dev`   | Server (`node --watch`) + Vite dev server        |
| `npm run build` | Build the client                                 |
| `npm start`     | Run the server; serves `client/dist` if present  |

## Configuration

Server tuning lives in `config.json` (all fields optional):

```json
{
  "host": "127.0.0.1",
  "port": 3001,
  "mcp": {
    "startupTimeoutMs": 15000,
    "toolTimeoutMs": 60000,
    "idleCloseMs": 300000
  },
  "chat": {
    "maxToolLoops": 8,
    "maxStreamRetries": 3
  }
}
```

The server binds to loopback by default and has no authentication — it is
meant for single-user local use. Do not expose it to untrusted networks.

## Notes

- API keys never touch the server's disk; they live in browser localStorage
  and are forwarded per request. Treat the server as trusted.
- `stdio` MCP servers run as local processes with your environment; pass
  secrets through the `env` fields rather than embedding them in commands.
- `scripts/demo-mcp-server.mjs` is an example stdio MCP server
  (`current_time`, `echo`) usable in Settings → MCP Servers or as a template.

## Architecture

```
server/src/   Express API + SSE chat streaming, SQLite store, OpenAI-compatible
              client, retry logic, MCP registry/agent loop
client/src/   React + Vite app: canvas, cards, composer, sidebar, search,
              markdown/math rendering, import/export, HTML export, settings
scripts/      demo-mcp-server.mjs (example stdio MCP server)
```

See [`PROJECT.md`](PROJECT.md) for the detailed codebase map and invariants.

## License

[MIT](LICENSE)

## AI Assistance Disclosure

100% AI generated, but properly tested and being used for many weeks now.
