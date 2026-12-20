# PROJECT.md — Forkable Chats

> **Note to LLMs and future contributors:** this file is the codebase map.
> Keep it in sync with reality (see [§6 Maintenance](#6-notes-to-llms--maintaining-this-file)).

## 1. Description

Forkable Chats is a local-first LLM chat application in which every conversation
is a **tree** explored on an infinite canvas. Messages are cards connected into
branches; the composer lives directly on the card the conversation continues
from, and clicking any card makes it the active tip — so edit-and-resend,
regeneration, and alternative replies all become navigable, comparable sibling
branches. The server saves the full tree in a single-user SQLite database.
The app works with **any OpenAI-compatible provider** (base URL + API key,
live `/models` discovery, per-model reasoning/effort control) and supports **MCP tool servers** (stdio and
HTTP/SSE), running a streaming agent loop: stream → tool calls → results →
continue, until the model answers. Provider credentials, models, MCP servers,
and theme live in browser localStorage. The React client renders the tree
as a size-aware tidy layout of cards on a pan/zoom surface with streaming
markdown, code highlighting, and KaTeX math.

## 2. Features

### Canvas & branching
- **Fork canvas is the only chat view** — infinite pannable (wheel) / zoomable
  (vertical drag, toolbar) surface; "fit whole tree" tool; no separate linear
  transcript. The footer outside the pannable area displays controls and the
  current zoom level.
- **Cards** show just the message (user text or assistant reply) with arrowed
  parent→child edges; the **active path is highlighted**.
- **Compose in place** — the composer renders on the active tip card; typing
  there grows the tree.
- **Fork anywhere** — clicking a card (or its fork button, which does the
  same) makes it the active tip; with existing children a sibling branch
  starts there (the composer shows a "New branch" note); card clicks never
  pan/zoom the canvas — only branch-map jumps and ‹ i/n › arrows center
  their target.
- **Selectable card text** — dragging across a message selects it (copy via
  ⌘C / right-click) instead of zooming; start the drag from empty space or a
  card's chrome to zoom. The click released after a selection never forks the
  card.
- **Edit-and-resend** a user message: the composer moves onto the parent card
  (or the virtual conversation-start card for the first message), pre-filled;
  sending rewrites it as a new branch. Even the opening prompt is forkable.
- **Regenerate** an assistant reply — a new sibling answer; switch models in the
  top bar first to compare models on the same prompt.
- **Branch cycling** — `‹ i/n ›` on any card steps between its branches; the
  view settles on the new branch's tip and the card flashes.
- **Card deletion** — a trash action on any card opens a confirm dialog
  (reporting how many cards below it are going too), then removes the card
  with its whole subtree; the active tip/composer move to the surviving
  parent (conversation start for a deleted root). Stop all replies in a
  branch before deleting it. Deleting a whole chat stops its replies.
- **Global search** — the sidebar search box matches titles and every
  node's message text across all conversations (case-insensitive, capped
  results, snippet with highlighted hit); clicking a hit opens that
  conversation and jumps/flashes the matching card.
- **Branch map** — a right-hand outline with role-colored dots, message
  snippets, and the active path. The Branches button toggles the panel and
  gives its space back to the canvas when collapsed on desktop. On narrow
  screens it opens above the canvas. Selecting a message centers and flashes
  its card and moves the composer to it.
- **Card sizing** — cards default to 45% of the canvas width (min 400px,
  tracked on window/sidebar resize) and keep that width while streaming
  (height grows only); right/bottom/corner edges are drag-resizable with
  floors, a manually sized height scrolls its content, and double-clicking
  a handle resets the axis. Layout is a tidy tree over
  `ResizeObserver`-measured card boxes.
- **Minimize all cards** — one toolbar toggle folds every card down to its
  header plus a three-line raw-text preview (the full message rides in the
  preview's hover tooltip), so far more of the tree fits on screen; when
  the mode turns on, the view pans to the conversation's start (the
  virtual start card when the composer hosts there, otherwise the first
  root card), anchored at the top-left like the initial view. Clicking it
  again restores the full cards, and switching conversations resets the
  mode. The composer host keeps its composer while minimized, and
  clicking a minimized card still forks — the composer simply appears on
  it.

### Chat & LLM
- **Any OpenAI-compatible provider** — base URL + API key; models fetched live
  from the provider's `GET /models` (rich metadata kept), plus manually added
  custom model ids.
- **Reasoning/effort control per model** — detection from provider metadata
  (`capabilities.reasoning.supported`) with an id-based fallback heuristic;
  fully user-overridable level set (`minimal/low/medium/high/…`) in Settings;
  per-chat effort picker in the top bar; `reasoning_effort` passes through
  untouched to the provider.
- **Parallel replies** across branches and chats. Send stays available on
  any card, with a Stop button on each live reply. A follow-up from a live
  reply uses the text and completed tool results available when it is sent.
  Live cards show a typing indicator or "Running tools…" as appropriate.
- **Tool-using replies stay one card** — interim notes stream in, and the
  model's next segment replaces them; earlier notes + tool runs are stashed in
  the node's `segments` and replayed into the provider history, so follow-ups
  keep full context.
- **System prompt** — a short built-in prompt (math-delimiter formatting
  rule) is always sent; the user's custom prompt (Settings → Models) is
  appended after it.
- **Markdown rendering** — GFM, syntax-highlighted code blocks with language
  header and copy button; the code palette follows the theme (GitHub dark in
  dark, GitHub light in light).
- **LaTeX math** (KaTeX) — `\(…\)`, `\[…\]`, and `$$…$$` delimiters
  (`singleDollar` math is deliberately disabled so prose dollars stay literal;
  LaTeX inside code chunks is never converted).
- **Error surfaces** — provider errors render on the assistant card (with a
  Retry button), MCP failures become warning notices, validation errors return
  400 with a field path.

### MCP tools
- **stdio and HTTP MCP servers** (`streamable-http` and `sse` transports, with
  `auto` fallback), configured in Settings as an `mcpServers` JSON block
  (Claude Desktop / nano-rag shape) — lenient parsing, strict validation with
  precise error paths, per-server **Test** button.
- **Agent loop** — stream → execute tool calls → feed results → continue,
  up to `chat.maxToolLoops`, after which the final iteration is forced without
  tools so the model must answer.
- **Namespaced tools** — `serverId__tool` (≤ 64 chars) so tools stay unique and
  provider-acceptable across servers.
- **Per-chat MCP picker** in the composer — toggle servers per conversation
  without touching global config; globally disabled servers stay listed but
  locked.
- **Connection cache** keyed by server configuration. Concurrent replies
  share connections for matching configurations. Each reply keeps the tool
  configuration it started with, and idle connections expire.

### Persistence & platform
- **SQLite conversation library** — the sidebar loads complete trees from
  the server. Changed chats are autosaved and save failures surface as toasts.
  The first load migrates the old browser chat list with its original IDs.
  Settings and UI preferences use localStorage.
- **JSON import/export** — sidebar buttons open multi-select dialogs.
  Exports download a self-describing file (`transfer.js`, §4.7) and may
  include or drop tool calls/results (per-node `segments`/`toolCalls`).
  Imports accept both flavors plus a raw `{conversations: …}` storage
  dump: every conversation/node gets fresh ids, node fields are
  defaulted, and parent/child links are reconciled (forgotten kids
  re-attached, parent-cycles broken into roots). The selected chats become
  visible after the SQLite transaction commits.
- **Browseable HTML export** (`htmlExport.js`, no import counterpart) —
  the Export dialog's second tab renders one conversation as a standalone
  `index.html` or a ZIP containing `index.html` and `data.json`. Node
  content is pre-rendered through the
  same markdown pipeline as live cards (KaTeX in MathML-only mode so the
  file needs no fonts; hljs classes baked in, both GitHub themes
  embedded), and a small embedded hash-router runtime provides card
  views, breadcrumbs, branch links, an outline sidebar, sibling cycling
  (‹ i/n › + arrow keys), a code-copy button, and a light/dark toggle.
  Hash links (`#/c/<nodeId>`) support browser back/forward. The split
  viewer fetches its sibling `data.json` when served and offers a file
  picker on `file://` or when the fetch fails. The viewer displays
  messages and error banners.
- **Dark / light / system themes** (design tokens; OS preference followed).
- **Collapsible navigation** — the sidebar toggles from the top bar and opens
  as an overlay on narrow screens.
- **Single-process production mode** — `npm run build && npm start` serves
  `client/dist` from the same Express server; dev mode uses Vite with an
  `/api` proxy.
- **Retries** — 429/5xx/network errors retried with exponential backoff at two
  layers (OpenAI SDK + chat loop), the loop layer only before the first token
  reaches the client so transcripts are never duplicated.
- **OpenCode Go gateway support** — the app sends its own user agent plus a
  stable per-conversation `x-opencode-session` header (required by opencode.ai
  hosts; ignored by others).

## 3. File hierarchy

Excluded as immaterial: `node_modules/`, `client/dist/` (build output,
gitignored), `package-lock.json` (generated), and media/font assets.

```
forkable-chats/
├── config.json                Server-only tuning: host, port, MCP timeouts, chat loop limits.
├── LICENSE                    MIT license.
├── package.json               npm workspaces root (server + client); dev/build/start scripts.
├── README.md                 User-facing docs: quick start, branching UX, architecture summary.
└── PROJECT.md                This file — codebase map for LLMs and developers.
```

### `server/` — Express backend

```
server/
├── package.json               Server workspace dependencies, including better-sqlite3.
└── src/
    ├── index.js               Opens SQLite and the MCP registry, mounts routes, and closes on shutdown.
    ├── config.js              Loads and validates config.json, merged over defaults.
    ├── conversations.js       SQLite store for full conversation trees and atomic batch writes.
    ├── routes.js              Conversation CRUD, /api/chat (SSE), /api/models, /api/mcp/tools, static client.
    ├── validation.js          Zod schemas for chat, model discovery, MCP, and conversation writes.
    ├── errors.js              ApiError class, error normalization (provider status/message), Express 4 async
    │                         `route()` wrapper, JSON error middleware.
    ├── sse.js                 Minimal SSE writer: one JSON `data:` frame per event; `: ping` keepalives.
    ├── services/
    │   └── chatService.js     The agent loop: MCP ensure + status events, retry-safe turn streaming, tool
    │                         execution, tool_result events, iteration events, maxToolLoops force-final.
    ├── llm/
    │   ├── client.js         Cached OpenAI SDK client factory (keyed by baseUrl+apiKey); custom user agent;
    │   │                     per-conversation x-opencode-session header for opencode.ai hosts only.
    │   ├── models.js         GET /models discovery + normalization (capabilities/limits metadata kept).
    │   ├── chatStream.js     Streams one assistant turn; reassembles tool-call deltas by index; emits
    │   │                     reasoning/content/tool_call events.
    │   └── retry.js          withRetry(): exponential backoff on 429, 5xx, and network-class failures.
    └── mcp/
        ├── normalize.js      Server-config normalization, `serverId__tool` namespacing (≤64 chars),
        │                     stable config hash for connection reuse.
        ├── registry.js       MCP connection cache (stdio + streamable-http/SSE with auto fallback), idle
        │                     GC sweep, reconnect-on-next-use, failing servers never abort the chat.
        └── tools.js           MCP tool → OpenAI tool definition; CallToolResult → readable text; safeJsonParse.
```

### `client/` — React 18 + Vite frontend

```
client/
├── index.html                SPA shell (color-scheme meta, #root mount).
├── package.json              Client workspace; deps: react, react-markdown, rehype-highlight, rehype-katex,
│                             remark-gfm, remark-math, katex, highlight.js, fflate (ZIP exports).
├── vite.config.js            Dev server on :5173 with /api → :3001 proxy.
└── src/
    ├── main.jsx              Bootstrap: StrictMode, KaTeX/highlight CSS, styles.css, mounts <App/>.
    ├── App.jsx               Layout + top-level handlers: settings/conversations state,
    │                         theme resolution, jump/flash, branch switching, editAt re-parenting, card
    │                         delete confirm flow, model/effort pickers, composer hosting via the active
    │                         leaf, export/import modal wiring, search-result jumps.
    ├── styles.css            Dark/light design tokens, component styles, and responsive layout.
    ├── models.js             Model list merge (discovered + custom), reasoning detection (metadata → id
    │                         heuristic → user overrides), effectiveEffort, chat-available MCP servers.
    ├── mcp.js                mcpServers JSON block ⇄ internal server array (lenient parse, strict
    │                         validation, canonical serialize).
    ├── systemPrompt.js       Built-in default system prompt (math delimiters) + compose helper:
    │                         effective prompt = built-in first, user's Settings prompt after.
    ├── api/client.js          HTTP JSON helpers and SSE consumption of /api/chat (frame buffering).
    ├── hooks/
    │   ├── useChat.js        Reply streams with independent cancellation and 60 ms delta buffers.
    │                         Handles send, regenerate, editing, payloads, and tool-segment history.
    │   └── useConversations.js  Loads the SQLite library and autosaves modified trees through the API.
    ├── state/
    │   ├── tree.js           Pure tree helpers: createNode/createConversation, visiblePath, tipOf,
    │   │                     subtreeIds (deletion scope), flattenMessages (segments → assistant+tool
    │   │                     message pairs; empties skipped).
    │   └── mutations.js      Immutable transitions: upsertNode, patchNode, setActiveLeaf, patchConversation,
    │                             toggleMcpServer, deleteNode (subtree removal + active-leaf repair).
    ├── storage/
    │   ├── settings.js       localStorage settings load/save (defaults merge, error-string returns).
    │   ├── conversations.js  One-time migration of the browser conversation library.
    │   └── prefs.js          localStorage UI prefs (defaults merge) — e.g. export "include tool calls".
    ├── transfer.js           JSON export payload builder (optional tool-call stripping) + defensive
    │                         parseImport: fresh ids, field defaults, parent/child reconciliation
    │                         (unlisted kids attached, parent-cycles broken); downloadJson helper.
    ├── htmlExport.js         Browseable-HTML export: pre-renders cards (markdown + MathML) for a
    │                         shared hash-router viewer. Downloads standalone index.html or ZIP
    │                         with index.html and data.json.
    ├── search.js             Global search: case-insensitive matches over titles + all node contents,
    │                         capped results with { before, match, after } snippets.
    └── components/
        ├── FlowCanvas.jsx    The fork canvas: tidy layout over measured sizes, pan/zoom/fit, wheel pan,
        │                     drag-up/down zoom, drag-slop click suppression (drags that start on card
        │                     text select it instead of zooming), viewport-relative default card width
        │                     (45%, min 400px), click-safe flash/jump reveal (with a delayed reveal that
        │                     lands after the conversation-switch fit, so search/map jumps end centered),
        │                     edges, virtual start card, toolbar (zoom / fit / minimize-all).
        ├── CanvasCard.jsx    One node as a card (memoized; value-compared
        │                     boxes/handlers): message-only body, branch nav ‹i/n›, fork/copy/edit/
        │                     regenerate/delete (fork mirrors the card click and hides on the
        │                     composer host; delete asks in App and hides on the live streaming
        │                     card), live tool status and per-reply Stop, minimized rendering, resize
        │                     handles (scale-corrected), selection-aware clicks, keyboard activation.
        ├── Composer.jsx      In-card composer: Enter sends / Shift+Enter newline, branch/edit notes,
        │                       MCP picker, host-key-aware autofocus.
        ├── McpPicker.jsx     Per-chat MCP popover: "MCP n/total" button, per-server toggles, locked rows
        │                       for globally disabled servers; McpPickerMenu exported for render checks.
        ├── Sidebar.jsx       Brand, New chat, global search box + results, conversation list (recency
        │                       order, two-step delete), Import/Export buttons,
        │                       Settings button.
        ├── ConfirmDialog.jsx Generic modal confirmation: message + Cancel/danger confirm (card deletion).
        ├── ExportModal.jsx   Tabbed dialog: "JSON backup" (multi-select chats + remembered
        │                       "include tool calls" checkbox → one download) and "Browseable
        │                       HTML" (single chat, standalone HTML or split ZIP).
        ├── ImportModal.jsx   File picker → parse → multi-select preview (flags files exported without
        │                       tool calls) → import callback; parse errors shown inline.
        ├── TreeMap.jsx       Branch outline with message previews, role-colored dots, active path,
        │                       keyboard navigation, and drag-to-pan with click suppression.
        ├── TopBar.jsx        Title, model and effort selectors, theme, settings, navigation toggles.
        ├── Welcome.jsx       Empty-state screen with an illustrated branching map and provider setup.
        ├── Markdown.jsx      Memoized (text-keyed) react-markdown + GFM + KaTeX + code shell; converts
        │                       \(…\)/\[…\] to $$…$$ outside code chunks; single-$ math disabled by design.
        │                       Exports normalizeMathDelimiters + CodeShell for the HTML export pipeline.
        ├── Modal.jsx         Generic modal (Escape/overlay close).
        ├── Select.jsx        Thin styled <select> wrapper.
        ├── Toast.jsx         useToasts hook (auto-dismiss, max 5) + Toasts renderer.
        ├── Icons.jsx         Inline SVG icon set (stroke style, currentColor).
        └── settings/
            ├── SettingsModal.jsx  Tab shell: Models / MCP Servers / Appearance.
            ├── ModelsTab.jsx      Provider fields (base URL, API key, system prompt), fetch models,
            │                      custom models, default model/effort, per-model reasoning toggles
            │                      and level chips (auto-detected → pinned override).
            ├── McpTab.jsx         mcpServers JSON editor (Apply/Reset), saved-server cards with Test.
            └── AppearanceTab.jsx  Theme picker (System / Dark / Light).
```

### `scripts/` — examples

```
scripts/
└── demo-mcp-server.mjs       Example stdio MCP server (current_time, echo) — handy as a Settings template.
```

## 4. Data schemas

### 4.1 Server config — `config.json`

Defaults live in `server/src/config.js`. The host defaults to the loopback
interface. Numeric values must be positive integers.

```jsonc
{
  "host": "127.0.0.1",
  "port": 3001,
  "mcp": { "startupTimeoutMs": 15000, "toolTimeoutMs": 60000, "idleCloseMs": 300000 },
  "chat": { "maxToolLoops": 8, "maxStreamRetries": 3 }
}
```

### 4.2 Settings — localStorage key `forkable-chats/settings/v1`

Loaded with a defaults-merge so missing fields are always present.

```jsonc
{
  "llm": {
    "baseUrl": "",          // OpenAI-compatible /v1 endpoint
    "apiKey": "",           // browser-only; forwarded per request, never stored server-side
    "model": "",            // current default model id
    "effort": "off",        // 'off' | one of the model's levels
    "systemPrompt": ""      // optional; sent after the built-in default prompt
  },
  "models": {
    "discovered": [ /* ModelInfo from /api/models */ ],
    "custom":       [ /* { id, displayName } added by hand */ ],
    "overrides": {          // modelId -> pinned reasoning config
      // "<modelId>": { "supported": true, "levels": ["low","medium","high"], "defaultEffort": "medium" }
    }
  },
  "mcp": { "servers": [ /* McpServer, below */ ] },
  "appearance": { "theme": "" }  // '' = follow OS, else 'dark' | 'light'
}
```

**ModelInfo** (normalized in `server/src/llm/models.js`):
`{ id, displayName, ownedBy?, reasoningSupported?: true|false, toolsSupported?, contextLength?, maxOutputTokens? }`

**McpServer** (client form; `enabled` is client-only and stripped before sending):
```jsonc
{ "id": "weather", "type": "stdio", "command": "npx", "args": ["…"], "env": { "KEY": "…" }, "enabled": true }
{ "id": "remote", "type": "http",  "url": "https://…/mcp", "headers": { … },
  "transport": "auto" | "streamable-http" | "sse", "enabled": true }
```
Server ids must match `^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$`. The Settings tab edits
these via the `mcpServers` JSON block (Claude Desktop / nano-rag shape, see
`client/src/mcp.js`).

### 4.3 Conversations — `data/conversations.sqlite`

The `conversations` table stores one row per chat with `id`, `updated_at`,
and `snapshot` (the complete tree as JSON). The legacy browser key
`forkable-chats/conversations/v1` uses `{ conversations: [...] }` and is
cleared after SQLite acknowledges the migration.

**Conversation:**
```jsonc
{
  "id": "uuid",             // doubles as the per-conversation sessionId sent to the server
  "title": "New chat",      // first message's first 60 chars
  "nodes": { /* nodeId -> Node */ },
  "activeLeafId": "node-id | null",  // the composer host; the visible path runs root → this leaf
  "mcpDisabledIds": [],     // server ids disabled for this chat only
  "createdAt": 0, "updatedAt": 0
}
```

**Node** (created by `client/src/state/tree.js`):
```jsonc
{
  "id": "uuid",
  "parentId": "uuid | null",
  "role": "user" | "assistant",
  "content": "",            // final/current segment text
  "reasoning": "",          // final/current reasoning (captured, never rendered on cards)
  "segments": [],           // completed earlier segments of a tool-loop reply: { content, reasoning, toolCalls }
  "toolCalls": [],          // current segment's calls: { id, name, argsJson, result: ToolResult | null }
  "notices": [],            // { level: 'warn', text } MCP/server warnings shown on the card
  "model": "provider/id | null",   // assistant nodes record which model produced them
  "error": null,            // provider/abort error message
  "createdAt": 0,
  "children": []            // ordered child ids — MUST stay in sync with each child's parentId
}
```

**ToolCall:** `{ id, name, argsJson, result }` where
`result = { isError: boolean, text: string, durationMs: number } | null` (null
while running).

### 4.4 HTTP API

| Method and route | Request → Response |
| ---------------- | ------------------ |
| `GET /api/conversations` | `{ conversations: Conversation[] }` ordered by recency |
| `POST /api/conversations` | `{ conversations: Conversation[] }` → `204` after inserting new IDs in one transaction |
| `PATCH /api/conversations` | `{ conversations: Conversation[] }` → `204` after updating existing IDs in one transaction |
| `DELETE /api/conversations/:id` | `204` after removing the row |
| `POST /api/chat` | `{ llm: { baseUrl, apiKey, model, reasoningEffort? }, systemPrompt?, messages: ChatMessage[], mcpServers: McpServer[], sessionId? }` → **SSE stream** |
| `POST /api/models` | `{ baseUrl, apiKey }` → `{ models: ModelInfo[] }` |
| `POST /api/mcp/tools` | `{ servers: McpServer[] }` → `{ servers: [{ serverId, ok, toolCount?, tools?, error? }] }` |

Conversation writes accept JSON bodies up to 64 MiB. The other JSON routes
accept bodies up to 4 MiB. Request schemas live in `server/src/validation.js`.

`ChatMessage` is the OpenAI shape: `{ role: 'user', content }` |
`{ role: 'assistant', content?, tool_calls?: [{ id, type: 'function', function: { name, arguments } }] }` |
`{ role: 'tool', tool_call_id, content }`.

Errors (non-streaming routes) return `{ error: { message, status } }`; `/api/chat`
validation failures also return JSON, while mid-stream failures become SSE
`error` events.

### 4.5 SSE event protocol (server → client, one JSON `data:` frame each)

| Event        | Payload | Meaning |
| ------------ | ------- | ------- |
| `status`     | `{ serverId, ok, toolCount? / error? }` | MCP server connect result. |
| `iteration`  | `{ index }` | Model continues after tool results; client stashes current card text into `segments`, clears it, streams the next segment into the same node. |
| `reasoning`  | `{ text }` | Reasoning delta. |
| `content`    | `{ text }` | Content delta. |
| `tool_call`  | `{ index, id, name }` | Announced once a streamed tool call's id+name are known. Emitted but currently ignored by the client. |
| `tool_calls` | `{ calls: [{ id, name, argsJson }] }` | Batch announcement when the turn ends with calls. |
| `tool_result`| `{ callId, name, isError, text, durationMs }` | One executed call's outcome. |
| `notice`     | `{ level, text }` | Non-fatal warnings (e.g. MCP server unavailable). |
| `error`      | `{ message }` | Fatal; rendered on the assistant card. |
| `done`       | `{}` | Success. |

### 4.6 UI prefs — localStorage key `forkable-chats/prefs/v1`

Flat map merged over defaults (`storage/prefs.js`), holding small remembered
UI choices:

```jsonc
{ "exportIncludeToolCalls": true }  // last choice in the export dialog
```

### 4.7 Import/export file (JSON, `transfer.js`)

```jsonc
{
  "format": "forkable-chats/export",
  "version": 1,
  "exportedAt": "2026-11-21T12:00:00.000Z",
  "includeToolCalls": true,   // false ⇒ every node exported with segments/toolCalls emptied
  "conversations": [ /* Conversation, §4.3 shape */ ]
}
```

`parseImport` also accepts a bare array or the raw localStorage shape
(`{ conversations: […] }`). Every import regenerates conversation and node
ids (remapping `parentId`/`children`/`activeLeafId`), defaults missing node
fields to the canonical shape, and reconciles links — declared children that
point back are kept in order, kids a parent forgot are appended, and
parent-cycles are detached into roots. Tool-call data is kept as-is when
present, so both export flavors import cleanly.

### 4.8 Browseable-HTML export (`htmlExport.js`)

A reading copy of one conversation with pre-rendered messages and any
per-node error banners. Both HTML formats use this payload.

```jsonc
{
  "format": "forkable-chats/html-export", "version": 1,
  "title": "…", "exportedAt": "…", "roots": ["nodeId…"], "activeLeafId": "…",
  "nodes": { /* id -> { id, role, model, parentId, children[], createdAt,
                error, html (pre-rendered), preview (plain-text snippet) } */ }
}
```

Standalone exports embed the payload in `<script type="application/json">`
and escape `<` as `\u003c` to protect the closing script tag. Split exports
write the payload to `data.json` and use a generic `index.html`. The runtime
escapes text and inserts pre-rendered `html` values into the card. The split
viewer uses a Content Security Policy to restrict scripts to its bundled runtime.

## 5. Notes for LLMs & developers working on this codebase

**Invariants — breaking these breaks the app subtly:**

1. **Tree sync**: every node's `children` array and each child's `parentId` must
   stay consistent. Always go through `state/mutations.js` (`upsertNode`,
   `patchNode`, `setActiveLeaf`) — never hand-edit nodes.
2. **One card per tool-loop reply**: `useChat`'s `iteration` handler moves
   `content`/`reasoning`/`toolCalls` into `segments` and resets them. Those
   segments are **never rendered**, but `flattenMessages` replays them as
   interleaved `assistant` + `tool` message pairs (empty segments skipped) —
   this is what keeps provider history correct. Any new node field must be
   handled in both places.
3. **Retry safety**: `chatService` retries a failed stream **only before the
   first delta reached the client** (`emitted` flag). After that, a retry would
   duplicate transcript text. Preserve this if touching the retry logic.
4. **Cards render message content only** — reasoning, tool calls, and notices
   data live on nodes but must not leak onto canvas cards.
5. **Math normalization**: `\(…\)`/`\[…\]` → `$$…$$` conversion happens
   outside code chunks only, and single-`$` inline math is disabled on purpose
   ("costs $5 and $10" must stay literal).

6. **Canvas render perf**: pan and zoom write the world transform once per
   animation frame. Tree geometry depends on structure and measured sizes.
   `CanvasCard` and `Markdown` are memoized, and live Markdown updates are
   deferred. Include new card props in `canvasCardPropsEqual` and keep
   card-facing handlers stable with the latest refs in App and FlowCanvas.

**Platform quirks:**

7. **Express 4 does not forward async rejections** — wrap async handlers with
   `route()` from `server/src/errors.js`.
8. **MCP tool names** are `serverId__tool`, hard limit 64 chars
   (`MAX_TOOL_NAME_LENGTH`), tool names must match `^[A-Za-z0-9_-]+$`. Server
   ids share the `MCP_ID` pattern (≤64 chars, starts alphanumeric).
9. **MCP registry reuse** keys connections and pending opens by the complete
   server config. Tool calls use the config attached at discovery. A
   "Not connected" error before dispatch allows one retry.
10. **`x-opencode-session`** is attached only for `opencode.ai` hosts; the custom
    `User-Agent` in `llm/client.js` is required by such gateways. The
    conversation's UUID doubles as the session id (used for routing/prompt
    caching).
11. **OpenAI SDK clients are cached** by `baseUrl + apiKey` (`llm/client.js`) —
    credential changes create new clients, they don't mutate old ones.
12. **Streaming persistence** is throttled to one save at a time. `useChat`
    buffers deltas for 60 ms, and `useConversations` checks for changed
    snapshots every 300 ms. Updates only affect existing IDs, so an in-flight
    autosave cannot recreate a deleted chat.

**Known issues / gotchas:**

13. Manual card resize state (`manualSizes` in `FlowCanvas`) is session-only
    React state — it intentionally does not survive reloads or conversation
    switches within a session beyond node-id uniqueness. The minimize-all
    toggle is likewise session-only React state, but it resets on every
    conversation switch — it is a per-chat viewing mode, not a sticky
    preference.
14. `client/dist/` is generated build output (gitignored) — never hand-edit;
    the server serves it only when present.
15. **Testing approach**: there is no test suite; when changing behavior,
    verify manually with `npm run dev` (or `npm run build && npm start`).
16. **ESM everywhere** (`"type": "module"`), Node ≥ 20, npm workspaces — run
    client/server commands via `npm run … -w server|client` or the root
    scripts. Ports: server `:3001`, Vite dev `:5173` (proxies `/api`).
17. **Card-text selection coordinates three files**: CSS makes
    `.canvas-card-body` selectable, FlowCanvas's drag handler skips presses
    that start there, and CanvasCard's click guard ignores clicks released
    while a text selection is active (so selecting never forks). Extend all
    three together when making more card areas selectable.
18. **The HTML export's embedded strings are template literals** (CSS +
    runtime in `htmlExport.js`): the runtime must never contain backticks
    or `${` sequences of its own, or it would interpolate at *export* time.
    Its JS uses plain string concatenation on purpose. KaTeX must stay in
    `output: 'mathml'` there — the app's default `htmlAndMathml` output
    needs KaTeX's CSS + fonts, which a single-file export cannot ship.

## 6. Notes to LLMs — maintaining this file

**Keep PROJECT.md updated with every relevant change.** Specifically:

- **Features**: added/removed/changed user-visible behavior → update §2.
- **File hierarchy**: created/deleted/moved files, or a file's role changed →
  update §3 (keep descriptions to 1–3 lines; skip generated files).
- **Schemas**: any change to localStorage shapes, `config.json`, API routes or
  request/response bodies, the SSE event set, or node/tree fields → update §4
  (note: localStorage keys are versioned `/v1` — a breaking shape change
  needs a new key plus a migration, not an in-place edit).
- **Invariants & gotchas**: new non-obvious constraints, ordering requirements,
  platform quirks, or known issues → add to §5 (and remove entries once fixed).
- Fixing a §5 "known issue" (e.g. the dead shutdown code) requires **both** a
  code fix and removing/adjusting the note here — a stale note is worse than
  none.
- When in doubt, keep this file **shorter and accurate** rather than longer:
  it is a map, not a changelog. Do not duplicate README content (setup, UX
  walkthrough) — link to it instead.
