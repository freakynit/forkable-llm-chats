// Browseable-HTML export: one conversation, with its data embedded in
// index.html or packaged alongside it as data.json.
//
// The viewer bundles its runtime and styles:
//   - every card's markdown is pre-rendered HERE with the same pipeline the
//     app's <Markdown> uses (GFM + syntax highlighting, baked-in classes);
//   - math is rendered as pure MathML (KaTeX `output: 'mathml'`) because a
//     standalone file cannot ship KaTeX's fonts — modern browsers render
//     MathML natively;
//   - the embedded runtime is a tiny hash router (`#/c/<nodeId>`), so every
//     link is local and the browser's back / forward buttons work, even when
//     the file is opened straight from disk.
//
// No import counterpart exists on purpose — chats come back through the JSON
// export. This file is a reading copy.
import { createElement } from 'react';
import ReactMarkdown from 'react-markdown';
import rehypeHighlight from 'rehype-highlight';
import rehypeKatex from 'rehype-katex';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';

import { CodeShell, normalizeMathDelimiters } from './components/Markdown.jsx';

// highlight.js' GitHub themes, vendored as strings (not `?raw` imports) so
// the module also loads outside Vite — the SSR render check bundles it with
// esbuild --packages=external for Node. Same files as the app's live code
// palette (main.jsx imports the dark one); refresh from
// highlight.js/styles/github{,-dark}.min.css when upgrading highlight.js.
const GITHUB_DARK_CSS = `pre code.hljs{display:block;overflow-x:auto;padding:1em}code.hljs{padding:3px 5px}/*!
  Theme: GitHub Dark
  Description: Dark theme as seen on github.com
  Author: github.com
  Maintainer: @Hirse
  Updated: 2021-05-15

  Outdated base version: https://github.com/primer/github-syntax-dark
  Current colors taken from GitHub's CSS
*/.hljs{color:#c9d1d9;background:#0d1117}.hljs-doctag,.hljs-keyword,.hljs-meta .hljs-keyword,.hljs-template-tag,.hljs-template-variable,.hljs-type,.hljs-variable.language_{color:#ff7b72}.hljs-title,.hljs-title.class_,.hljs-title.class_.inherited__,.hljs-title.function_{color:#d2a8ff}.hljs-attr,.hljs-attribute,.hljs-literal,.hljs-meta,.hljs-number,.hljs-operator,.hljs-selector-attr,.hljs-selector-class,.hljs-selector-id,.hljs-variable{color:#79c0ff}.hljs-meta .hljs-string,.hljs-regexp,.hljs-string{color:#a5d6ff}.hljs-built_in,.hljs-symbol{color:#ffa657}.hljs-code,.hljs-comment,.hljs-formula{color:#8b949e}.hljs-name,.hljs-quote,.hljs-selector-pseudo,.hljs-selector-tag{color:#7ee787}.hljs-subst{color:#c9d1d9}.hljs-section{color:#1f6feb;font-weight:700}.hljs-bullet{color:#f2cc60}.hljs-emphasis{color:#c9d1d9;font-style:italic}.hljs-strong{color:#c9d1d9;font-weight:700}.hljs-addition{color:#aff5b4;background-color:#033a16}.hljs-deletion{color:#ffdcd7;background-color:#67060c}`;

const GITHUB_LIGHT_CSS = `pre code.hljs{display:block;overflow-x:auto;padding:1em}code.hljs{padding:3px 5px}/*!
  Theme: GitHub
  Description: Light theme as seen on github.com
  Author: github.com
  Maintainer: @Hirse
  Updated: 2021-05-15

  Outdated base version: https://github.com/primer/github-syntax-light
  Current colors taken from GitHub's CSS
*/.hljs{color:#24292e;background:#fff}.hljs-doctag,.hljs-keyword,.hljs-meta .hljs-keyword,.hljs-template-tag,.hljs-template-variable,.hljs-type,.hljs-variable.language_{color:#d73a49}.hljs-title,.hljs-title.class_,.hljs-title.class_.inherited__,.hljs-title.function_{color:#6f42c1}.hljs-attr,.hljs-attribute,.hljs-literal,.hljs-meta,.hljs-number,.hljs-operator,.hljs-selector-attr,.hljs-selector-class,.hljs-selector-id,.hljs-variable{color:#005cc5}.hljs-meta .hljs-string,.hljs-regexp,.hljs-string{color:#032f62}.hljs-built_in,.hljs-symbol{color:#e36209}.hljs-code,.hljs-comment,.hljs-formula{color:#6a737d}.hljs-name,.hljs-quote,.hljs-selector-pseudo,.hljs-selector-tag{color:#22863a}.hljs-subst{color:#24292e}.hljs-section{color:#005cc5;font-weight:700}.hljs-bullet{color:#735c0f}.hljs-emphasis{color:#24292e;font-style:italic}.hljs-strong{color:#24292e;font-weight:700}.hljs-addition{color:#22863a;background-color:#f0fff4}.hljs-deletion{color:#b31d28;background-color:#ffeef0}`;

// Same processor shape as Markdown.jsx (stable plugin identities), but with
// MathML-only KaTeX for the reasons above.
const REMARK_PLUGINS = [[remarkMath, { singleDollarTextMath: false }], remarkGfm];
const REHYPE_PLUGINS = [[rehypeKatex, { output: 'mathml' }], rehypeHighlight];
const COMPONENTS = { pre: CodeShell };

// Renders one node's message text to a static HTML string. react-markdown
// drops raw HTML in the source markdown by default, so the output is safe
// to embed as-is.
async function renderMarkdownHtml(renderToStaticMarkup, text) {
  return renderToStaticMarkup(
    createElement(
      ReactMarkdown,
      {
        remarkPlugins: REMARK_PLUGINS,
        rehypePlugins: REHYPE_PLUGINS,
        components: COMPONENTS,
      },
      normalizeMathDelimiters(text ?? ''),
    ),
  );
}

// Plain-text snippet for link rows and the outline. Code blocks and table
// structure disappear (they are long and noisy in previews); the rest keeps
// its visible text.
function previewText(content, max = 120) {
  const flat = (content ?? '')
    .replace(/```[\s\S]*?(?:```|$)/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/(\*\*|__|\*|~~)/g, '')
    .replace(/^\s*\|?[\s:|-]*\|[\s:|-]*$/gm, ' ')
    .replace(/\|/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (flat === '') return '';
  return flat.length > max ? flat.slice(0, max - 1).trimEnd() + '…' : flat;
}

// Builds the export payload: nodes with pre-rendered content plus the
// skeleton the runtime router needs. `children` only keeps ids that exist.
async function buildConversationData(conversation) {
  const { renderToStaticMarkup } = await import('react-dom/server');
  const nodes = {};
  for (const [id, node] of Object.entries(conversation.nodes ?? {})) {
    nodes[id] = {
      id,
      role: node.role,
      model: typeof node.model === 'string' ? node.model : null,
      parentId: node.parentId && conversation.nodes[node.parentId] ? node.parentId : null,
      children: (Array.isArray(node.children) ? node.children : []).filter(
        (childId) => conversation.nodes[childId],
      ),
      createdAt: typeof node.createdAt === 'number' ? node.createdAt : null,
      error: typeof node.error === 'string' ? node.error : null,
      html: await renderMarkdownHtml(renderToStaticMarkup, node.content ?? ''),
      preview: previewText(node.content ?? ''),
    };
  }
  const roots = Object.values(nodes)
    .filter((node) => !node.parentId)
    .sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0))
    .map((node) => node.id);

  let activeLeafId = null;
  if (conversation.activeLeafId && nodes[conversation.activeLeafId]) {
    activeLeafId = conversation.activeLeafId;
  } else if (roots.length > 0) {
    // Deepest node down the first-child chain (same rule as imports).
    let current = nodes[roots[0]];
    while (current.children.length > 0) current = nodes[current.children[0]];
    activeLeafId = current.id;
  }

  return {
    format: 'forkable-chats/html-export',
    version: 1,
    title: conversation.title || 'New chat',
    exportedAt: new Date().toISOString(),
    roots,
    activeLeafId,
    nodes,
  };
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function buildConversationHtml(conversation) {
  return renderDocument(await buildConversationData(conversation));
}

function renderDocument(data) {
  // Escape '<' in embedded JSON so a string cannot close the script tag.
  const embedded = data ? JSON.stringify(data).replace(/</g, '\\u003c') : null;
  // The split viewer reads HTML from a separate file. Allow only the viewer's
  // own script to run, even if that file contains active markup.
  const nonce = data ? null : Array.from(
    crypto.getRandomValues(new Uint8Array(16)),
    (byte) => byte.toString(16).padStart(2, '0'),
  ).join('');
  return [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="color-scheme" content="dark light">',
    ...(nonce ? [
      `<meta http-equiv="Content-Security-Policy" content="script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; connect-src 'self'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'">`,
    ] : []),
    `<title>${data ? `${escapeHtml(data.title)} · ` : ''}Forkable Chats</title>`,
    `<style>${EXPORT_CSS}</style>`,
    `<style id="hljs-dark" media="(prefers-color-scheme: dark)">${GITHUB_DARK_CSS}</style>`,
    `<style id="hljs-light" media="(prefers-color-scheme: light)">${GITHUB_LIGHT_CSS}</style>`,
    '</head>',
    '<body>',
    '<div class="app" id="app">',
    '  <aside class="side" id="side"><nav class="outline" id="outline"></nav></aside>',
    '  <div class="main">',
    '    <header class="top">',
    '      <button type="button" class="icon-btn" id="menu" aria-label="Toggle outline">' +
    '        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">' +
    '          <path d="M4 6h16M4 12h16M4 18h16"/>' +
    '        </svg>' +
    '      </button>',
    '      <a class="brand" href="#/">',
    '        <svg width="17" height="17" viewBox="0 0 24 24" fill="none">',
    '          <circle cx="6" cy="5" r="2.6" stroke="currentColor" stroke-width="2"/>',
    '          <circle cx="6" cy="19" r="2.6" stroke="currentColor" stroke-width="2"/>',
    '          <circle cx="18" cy="10" r="2.6" stroke="currentColor" stroke-width="2"/>',
    '          <path d="M6 7.6v8.8M18 12.6c0 3.2-3.4 4.7-8.4 5.4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    '        </svg>',
    '        <span>Forkable Chats</span>',
    '      </a>',
    '      <span class="top-title" id="top-title"></span>',
    '      <button type="button" class="icon-btn" id="theme" aria-label="Toggle theme"></button>',
    '    </header>',
    '    <main class="content" id="content">' +
      (data ? '' : '<div class="page"><p role="status">Loading data.json…</p></div>') +
      '</main>',
    '  </div>',
    '</div>',
    ...(embedded ? [`<script type="application/json" id="data">${embedded}</script>`] : []),
    `<script${nonce ? ` nonce="${nonce}"` : ''}>${RUNTIME_JS}</script>`,
    '</body>',
    '</html>',
    ''].join('\n');
}

export async function exportConversationHtml(conversation, { split = false } = {}) {
  if (!split) {
    const html = await buildConversationHtml(conversation);
    downloadFile('index.html', new Blob([html], { type: 'text/html' }));
    return;
  }

  const [data, { strToU8, zipSync }] = await Promise.all([
    buildConversationData(conversation),
    import('fflate'),
  ]);
  const zip = zipSync({
    'index.html': strToU8(renderDocument(null)),
    'data.json': strToU8(JSON.stringify(data, null, 2)),
  }, { level: 1 });
  downloadFile('forkable-chat.zip', new Blob([zip], { type: 'application/zip' }));
}

function downloadFile(filename, blob) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

// ---------------------------------------------------------------------------
// Embedded stylesheet. Tokens mirror the app's palette; markdown + code
// styles echo the live cards (styles.css "Markdown" section) so an export
// reads exactly like the app.
// ---------------------------------------------------------------------------
const EXPORT_CSS = `
:root {
  --bg: #0f0f14;
  --bg-elev: #17171e;
  --bg-inset: #13131a;
  --bg-hover: #1e1e27;
  --border: #262630;
  --border-soft: #1e1e27;
  --text: #e9e9ee;
  --text-muted: #a0a0ac;
  --text-faint: #6e6e7a;
  --accent: #6e7bff;
  --accent-hover: #828cff;
  --accent-soft: rgba(110, 123, 255, 0.12);
  --accent-border: rgba(110, 123, 255, 0.38);
  --danger: #e5697f;
  --danger-soft: rgba(229, 105, 127, 0.12);
  --ok: #4cc38a;
  --code-bg: #0d1117;
  --code-head: #161b22;
  --shadow: 0 12px 32px rgba(0, 0, 0, 0.35);
  --radius: 10px;
  --radius-lg: 14px;
  --font: -apple-system, BlinkMacSystemFont, 'Inter', 'Segoe UI', Roboto, sans-serif;
  --mono: ui-monospace, 'SF Mono', 'JetBrains Mono', Menlo, Consolas, monospace;
  color-scheme: dark;
}
:root[data-theme='light'] {
  --bg: #f5f5f8;
  --bg-elev: #ffffff;
  --bg-inset: #efeff4;
  --bg-hover: #e9e9f0;
  --border: #e1e1ea;
  --border-soft: #eaeaf1;
  --text: #1b1b23;
  --text-muted: #5d5d6b;
  --text-faint: #9a9aa7;
  --accent: #5b5fe0;
  --accent-hover: #494dd1;
  --accent-soft: rgba(91, 95, 224, 0.09);
  --accent-border: rgba(91, 95, 224, 0.32);
  --danger: #c74459;
  --danger-soft: rgba(199, 68, 89, 0.1);
  --ok: #2e9e6b;
  --code-bg: #f6f8fa;
  --code-head: #eef1f5;
  --shadow: 0 12px 32px rgba(25, 25, 40, 0.1);
  color-scheme: light;
}
* { box-sizing: border-box; }
html, body { height: 100%; }
body {
  margin: 0;
  font-family: var(--font);
  font-size: 15px;
  line-height: 1.6;
  color: var(--text);
  background: var(--bg);
  -webkit-font-smoothing: antialiased;
}
button {
  font: inherit;
  color: inherit;
  background: none;
  border: none;
  cursor: pointer;
  padding: 0;
}
a { color: var(--accent); text-decoration: none; }
a:hover { color: var(--accent-hover); }
::selection { background: var(--accent-soft); }
*::-webkit-scrollbar { width: 9px; height: 9px; }
*::-webkit-scrollbar-thumb { background: var(--border); border-radius: 8px; }
*::-webkit-scrollbar-track { background: transparent; }

.app { display: flex; height: 100%; overflow: hidden; }
.side {
  width: 264px;
  flex-shrink: 0;
  border-right: 1px solid var(--border-soft);
  background: var(--bg-elev);
  overflow-y: auto;
  padding: 12px 8px;
}
.outline-head {
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--text-faint);
  padding: 4px 10px 10px;
}
.outline-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 8px;
  border-radius: 7px;
  font-size: 12.5px;
  color: var(--text-muted);
  line-height: 1.35;
  white-space: nowrap;
  overflow: hidden;
}
.outline-item:hover { background: var(--bg-hover); color: var(--text); }
.outline-item.current {
  background: var(--accent-soft);
  color: var(--text);
  font-weight: 600;
}
.outline-item.on-path { color: var(--text); }
.outline-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.role-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
  background: var(--text-faint);
}
.role-dot.user { background: var(--accent); }
.role-dot.assistant { background: var(--ok); }

.main { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.top {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 18px;
  border-bottom: 1px solid var(--border-soft);
  background: var(--bg-elev);
  flex-shrink: 0;
}
.brand {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 700;
  font-size: 14px;
  color: var(--text);
}
.brand svg { color: var(--accent); flex-shrink: 0; }
.top-title {
  flex: 1;
  min-width: 0;
  font-size: 13px;
  color: var(--text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 8px;
  color: var(--text-muted);
  flex-shrink: 0;
}
.icon-btn:hover { background: var(--bg-hover); color: var(--text); }
#menu { display: none; }

.content {
  flex: 1;
  overflow-y: auto;
  padding: 26px 20px 80px;
}
.page { max-width: 820px; margin: 0 auto; }

/* Breadcrumb */
.crumbs {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
  font-size: 12.5px;
  color: var(--text-faint);
  margin-bottom: 14px;
  min-height: 22px;
}
.crumbs a { color: var(--text-muted); }
.crumbs a:hover { color: var(--accent); }
.crumbs .sep { color: var(--text-faint); }
.crumbs .here { color: var(--text); font-weight: 600; }
.crumbs .pos { margin-left: auto; display: flex; align-items: center; gap: 6px; }
.crumbs .pos a {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 22px;
  height: 22px;
  border-radius: 6px;
  border: 1px solid var(--border);
  color: var(--text-muted);
  font-size: 12px;
}
.crumbs .pos a:hover { border-color: var(--accent-border); color: var(--accent); }
.crumbs .pos a[aria-disabled='true'] { opacity: 0.4; pointer-events: none; }

/* Card */
.card {
  background: var(--bg-elev);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
  padding: 22px 26px;
}
.card-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 14px;
  flex-wrap: wrap;
}
.card-role {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  font-weight: 700;
  color: var(--text-muted);
}
.card-role .role-dot { width: 9px; height: 9px; }
.card-model, .card-time {
  font-size: 11.5px;
  color: var(--text-faint);
  border: 1px solid var(--border);
  border-radius: 20px;
  padding: 1px 9px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 240px;
}
.card-error {
  margin: 0 0 14px;
  padding: 10px 14px;
  border-radius: var(--radius);
  border: 1px solid var(--danger);
  background: var(--danger-soft);
  color: var(--danger);
  font-size: 13.5px;
  word-break: break-word;
}
.card-empty { color: var(--text-faint); font-style: italic; margin: 0; }

/* Branch / link rows */
.rows-label {
  margin: 26px 0 10px;
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--text-faint);
}
.row-link {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 11px 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg-elev);
  color: var(--text);
  margin-bottom: 8px;
}
.row-link:hover {
  border-color: var(--accent-border);
  background: var(--accent-soft);
  color: var(--text);
}
.row-link:hover .row-preview { color: var(--text); }
.row-link .role-dot { flex-shrink: 0; }
.row-preview {
  flex: 1;
  min-width: 0;
  font-size: 13.5px;
  color: var(--text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.row-preview .row-tag {
  display: inline-block;
  font-size: 10.5px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--accent);
  margin-right: 7px;
}
.row-arrow { color: var(--text-faint); flex-shrink: 0; font-size: 13px; }
.row-link:hover .row-arrow { color: var(--accent); }

/* Home */
.hero { padding: 24px 0 10px; }
.hero h1 { margin: 0 0 6px; font-size: 26px; line-height: 1.25; }
.hero .hero-meta { color: var(--text-muted); font-size: 13px; }
.hero .hero-meta b { color: var(--text); font-weight: 600; }
.hero-hint {
  margin: 18px 0 0;
  padding: 12px 16px;
  border: 1px dashed var(--border);
  border-radius: var(--radius);
  color: var(--text-muted);
  font-size: 13px;
}

/* Markdown (mirrors the app's card styles) */
.markdown { word-break: break-word; }
.markdown > *:first-child { margin-top: 0; }
.markdown > *:last-child { margin-bottom: 0; }
.markdown p { margin: 0 0 12px; }
.markdown h1, .markdown h2, .markdown h3, .markdown h4 { margin: 20px 0 10px; line-height: 1.3; }
.markdown h1 { font-size: 1.45em; }
.markdown h2 { font-size: 1.25em; }
.markdown h3 { font-size: 1.1em; }
.markdown ul, .markdown ol { margin: 0 0 12px; padding-left: 1.5em; }
.markdown li { margin: 3px 0; }
.markdown blockquote {
  margin: 0 0 12px;
  border-left: 3px solid var(--border);
  padding: 2px 0 2px 12px;
  color: var(--text-muted);
}
.markdown hr { border: none; border-top: 1px solid var(--border); margin: 16px 0; }
.markdown img { max-width: 100%; border-radius: 6px; }
.markdown table {
  border-collapse: collapse;
  margin: 0 0 12px;
  display: block;
  overflow-x: auto;
  max-width: 100%;
}
.markdown th, .markdown td { border: 1px solid var(--border); padding: 5px 10px; font-size: 13.5px; }
.markdown th { background: var(--bg-inset); }
.markdown :not(pre) > code {
  font-family: var(--mono);
  font-size: 0.86em;
  background: var(--bg-inset);
  border: 1px solid var(--border-soft);
  border-radius: 5px;
  padding: 0.5px 5px;
}

/* Math — pure MathML here (no KaTeX fonts in a single file). */
.markdown .katex { font-size: 1.06em; }
.markdown math[display='block'] {
  display: block;
  text-align: center;
  margin: 14px 0;
  overflow-x: auto;
  overflow-y: hidden;
  padding-bottom: 4px;
}
.markdown .katex-error { color: var(--danger); }

/* Code shell (same shape as live cards; hljs colors come from the two
   theme stylesheets above, so highlighting follows the page theme). */
.code-shell {
  margin: 0 0 12px;
  border-radius: var(--radius);
  overflow: hidden;
  border: 1px solid var(--border);
}
.code-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 5px 12px;
  background: var(--code-head);
  border-bottom: 1px solid var(--border);
}
.code-head span {
  font-family: var(--mono);
  font-size: 11px;
  color: var(--text-faint);
  text-transform: lowercase;
}
.code-head button { font-size: 11.5px; color: var(--text-muted); }
.code-head button:hover { color: var(--text); }
.code-shell pre {
  margin: 0;
  padding: 12px 14px;
  background: var(--code-bg);
  overflow-x: auto;
  font-size: 13px;
  line-height: 1.5;
}
.code-shell code { font-family: var(--mono); background: none; padding: 0; }

@media (max-width: 900px) {
  .side {
    position: fixed;
    top: 0;
    bottom: 0;
    left: 0;
    z-index: 20;
    box-shadow: var(--shadow);
    transform: translateX(-100%);
    transition: transform 0.18s ease;
    padding-top: 14px;
  }
  .app.side-open .side { transform: none; }
  #menu { display: inline-flex; }
  .content { padding: 18px 14px 70px; }
  .card { padding: 18px 16px; }
}
`;

// ---------------------------------------------------------------------------
// Embedded runtime: data loading, hash router, and views. String concatenation
// on purpose — this lives inside a template literal in the exporter, so it
// must not contain backticks or dollar-brace sequences of its own.
// ---------------------------------------------------------------------------
const RUNTIME_JS = `
(async function () {
  'use strict';
  var contentEl = document.getElementById('content');
  var embedded = document.getElementById('data');
  var DATA = embedded ? JSON.parse(embedded.textContent) : await loadExternalData();
  var NODES = DATA.nodes;
  var outlineEl = document.getElementById('outline');
  var titleEl = document.getElementById('top-title');
  var currentId = null;

  async function loadExternalData() {
    if (location.protocol === 'file:') {
      return pickDataFile('Choose the data.json file from this export.');
    }

    try {
      var response = await fetch('./data.json', { mode: 'same-origin' });
      if (!response.ok) throw new Error('Could not load data.json');
      return parseExternalData(await response.text());
    } catch (error) {
      return pickDataFile('Could not load data.json. Keep it next to index.html, or select it below.');
    }
  }

  function parseExternalData(text) {
    var data = JSON.parse(text);
    if (!data || data.format !== 'forkable-chats/html-export' || data.version !== 1 ||
        typeof data.title !== 'string' || !Array.isArray(data.roots) ||
        !data.nodes || typeof data.nodes !== 'object' || Array.isArray(data.nodes)) {
      throw new Error('Invalid HTML export data');
    }
    return data;
  }

  function pickDataFile(message) {
    contentEl.innerHTML = '<div class="page"><div class="hero">' +
      '<h1>Load chat data</h1><p id="data-status" role="status"></p>' +
      '<input type="file" id="data-file" accept=".json,application/json" ' +
      'aria-label="Choose data.json" aria-describedby="data-status">' +
      '</div></div>';
    var input = document.getElementById('data-file');
    var status = document.getElementById('data-status');
    status.textContent = message;

    return new Promise(function (resolve) {
      input.addEventListener('change', async function () {
        var file = input.files[0];
        if (!file) return;
        input.disabled = true;
        try {
          resolve(parseExternalData(await file.text()));
        } catch (error) {
          status.textContent = 'Could not read this file. Choose the data.json from a browseable HTML export.';
          input.value = '';
          input.disabled = false;
          input.focus();
        }
      });
    });
  }

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function node(id) { return Object.hasOwn(NODES, id) ? NODES[id] : null; }
  function kids(id) {
    var n = node(id);
    return n ? n.children.filter(node) : [];
  }
  function pathOf(id) {
    var path = [];
    var cur = node(id);
    while (cur) { path.unshift(cur); cur = cur.parentId ? node(cur.parentId) : null; }
    return path;
  }
  function pathSet(leafId) {
    var set = {};
    var cur = leafId ? node(leafId) : null;
    while (cur) { set[cur.id] = true; cur = cur.parentId ? node(cur.parentId) : null; }
    return set;
  }
  function fmtDate(ts) {
    if (!ts) return '';
    var d = new Date(ts);
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) +
      ' · ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  }
  function roleLabel(n) { return n.role === 'user' ? 'You' : 'Assistant'; }
  function dotClass(n) { return 'role-dot ' + (n.role === 'user' ? 'user' : 'assistant'); }

  // ---- Shared link row (branches, roots, resume) ------------------------
  function rowLink(targetId, extraTag) {
    var n = node(targetId);
    if (!n) return '';
    var tag = extraTag ? '<span class="row-tag">' + esc(extraTag) + '</span>' : '';
    var preview = n.preview || (n.role === 'user' ? 'Your message' : '(no text)');
    return '<a class="row-link" href="#/c/' + n.id + '">' +
      '<span class="' + dotClass(n) + '"></span>' +
      '<span class="row-preview">' + tag + esc(preview) + '</span>' +
      '<span class="row-arrow">&#8250;</span></a>';
  }

  // ---- Outline sidebar ---------------------------------------------------
  function outlineItem(n, depth, onPath) {
    var pad = Math.min(depth, 12) * 14 + 10;
    var label = n.preview ? n.preview.slice(0, 60) : (n.role === 'user' ? 'Your message' : '(no text)');
    return '<a class="outline-item' + (onPath ? ' on-path' : '') + '" ' +
      'id="oi-' + n.id + '" href="#/c/' + n.id + '" style="padding-left:' + pad + 'px" ' +
      'title="' + esc(roleLabel(n)) + '">' +
      '<span class="' + dotClass(n) + '"></span>' +
      '<span class="outline-text">' + esc(label) + '</span></a>';
  }
  function buildOutline() {
    var active = pathSet(DATA.activeLeafId);
    var html = '<div class="outline-head">Outline · ' + Object.keys(NODES).length + ' cards</div>';
    function walk(id, depth) {
      var n = node(id);
      if (!n) return;
      html += outlineItem(n, depth, active[id]);
      for (var i = 0; i < n.children.length; i++) walk(n.children[i], depth + 1);
    }
    for (var i = 0; i < DATA.roots.length; i++) walk(DATA.roots[i], 0);
    outlineEl.innerHTML = html;
  }
  function markOutline() {
    var items = outlineEl.querySelectorAll('.outline-item');
    for (var i = 0; i < items.length; i++) items[i].classList.remove('current');
    if (!currentId) return;
    var el = document.getElementById('oi-' + currentId);
    if (el) {
      el.classList.add('current');
      if (el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
    }
  }

  // ---- Card view ---------------------------------------------------------
  function renderCard(id) {
    var n = node(id);
    if (!n) return renderHome();
    currentId = id;
    var path = pathOf(id);
    var parent = n.parentId ? node(n.parentId) : null;
    var siblings = parent ? kids(parent.id) : [];
    var sibIndex = siblings.indexOf(id);

    var crumbs = '';
    for (var i = 0; i < path.length - 1; i++) {
      crumbs += '<a href="#/c/' + path[i].id + '">' + esc(shortCrumb(path[i])) + '</a>' +
        '<span class="sep">/</span>';
    }
    crumbs += '<span class="here">' + esc(shortCrumb(n)) + '</span>';

    // Sibling branch cycler (i/n) — mirrors the app's ‹ i/n › control.
    var pos = '';
    if (siblings.length > 1) {
      var prev = siblings[(sibIndex - 1 + siblings.length) % siblings.length];
      var next = siblings[(sibIndex + 1) % siblings.length];
      pos = '<span class="pos">' +
        '<a href="#/c/' + prev + '" title="Previous branch">&#8249;</a>' +
        '<span>' + (sibIndex + 1) + '/' + siblings.length + '</span>' +
        '<a href="#/c/' + next + '" title="Next branch">&#8250;</a></span>';
    }

    var head = '<div class="card-head">' +
      '<span class="card-role"><span class="' + dotClass(n) + '"></span>' + esc(roleLabel(n)) + '</span>' +
      (n.model ? '<span class="card-model" title="' + esc(n.model) + '">' + esc(n.model) + '</span>' : '') +
      (n.createdAt ? '<span class="card-time">' + esc(fmtDate(n.createdAt)) + '</span>' : '') +
      '</div>';

    var body = n.html ||
      '<p class="card-empty">' + (n.error ? 'The reply failed before any text arrived.' : '(no text)') + '</p>';
    var error = n.error ? '<p class="card-error">' + esc(n.error) + '</p>' : '';

    // Children rows — the child on the app's active path is labeled so the
    // "main" line of conversation is easy to follow while browsing.
    var children = kids(id);
    var active = pathSet(DATA.activeLeafId);
    var rows = '';
    for (var c = 0; c < children.length; c++) {
      rows += rowLink(children[c], active[children[c]] ? 'on path' : null);
    }
    var rowsBlock = rows ?
      '<h2 class="rows-label">' + (children.length > 1 ?
        'Continues · ' + children.length + ' branches' : 'Continues') + '</h2>' + rows : '';

    titleEl.textContent = DATA.title;
    document.title = (n.preview ? n.preview.slice(0, 60) : roleLabel(n)) + ' · ' + DATA.title;

    contentEl.innerHTML =
      '<div class="page">' +
      '<div class="crumbs">' + crumbs + pos + '</div>' +
      '<article class="card">' + head + error + '<div class="markdown">' + body + '</div></article>' +
      (parent ? '<h2 class="rows-label">Up</h2>' + rowLink(parent.id) : '') +
      rowsBlock +
      '</div>';
    contentEl.scrollTop = 0;
  }

  function shortCrumb(n) {
    var label = n.preview ? n.preview.slice(0, 24) : roleLabel(n);
    return n.role === 'user' ? 'You: ' + label : label;
  }

  // ---- Home view ---------------------------------------------------------
  function renderHome() {
    currentId = null;
    var count = Object.keys(NODES).length;
    var forks = 0;
    for (var k in NODES) if (kids(k).length > 1) forks++;

    var meta = '<b>' + count + '</b> card' + (count === 1 ? '' : 's') +
      ' · <b>' + forks + '</b> fork' + (forks === 1 ? '' : 's') +
      ' · exported ' + esc(new Date(DATA.exportedAt).toLocaleDateString());

    var resume = '';
    if (DATA.activeLeafId && node(DATA.activeLeafId)) {
      resume = '<h2 class="rows-label">Resume</h2>' +
        rowLink(DATA.activeLeafId, 'where you left off');
    }
    var startRows = '';
    for (var i = 0; i < DATA.roots.length; i++) {
      startRows += rowLink(DATA.roots[i], DATA.roots.length > 1 ? 'start ' + (i + 1) : 'start here');
    }

    titleEl.textContent = DATA.title;
    document.title = DATA.title + ' · Forkable Chats';

    contentEl.innerHTML =
      '<div class="page">' +
      '<div class="hero">' +
      '<h1>' + esc(DATA.title) + '</h1>' +
      '<p class="hero-meta">' + meta + '</p>' +
      (count === 0
        ? '<p class="hero-hint">This conversation has no cards yet.</p>'
        : '<p class="hero-hint">Every link in this file is local. Follow the conversation card by card, ' +
          'compare branches with the ‹ i/n › arrows, use the outline on the left to jump anywhere — ' +
          'and your browser\\u2019s back button always works.</p>') +
      '</div>' +
      resume +
      (count > 0 ? '<h2 class="rows-label">Start reading</h2>' + startRows : '') +
      '</div>';
    contentEl.scrollTop = 0;
  }

  // ---- Router ------------------------------------------------------------
  function route() {
    var match = /^#\\/c\\/(.+)$/.exec(location.hash || '');
    if (match && node(match[1])) renderCard(match[1]);
    else renderHome();
    markOutline();
    document.getElementById('app').classList.remove('side-open');
  }
  window.addEventListener('hashchange', route);

  // ---- Keyboard: ← / → step between sibling branches --------------------
  document.addEventListener('keydown', function (event) {
    if (event.altKey || event.ctrlKey || event.metaKey || !currentId) return;
    var n = node(currentId);
    if (!n || !n.parentId) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    var siblings = kids(n.parentId);
    if (siblings.length < 2) return;
    var index = siblings.indexOf(currentId);
    var target = event.key === 'ArrowLeft'
      ? siblings[(index - 1 + siblings.length) % siblings.length]
      : siblings[(index + 1) % siblings.length];
    location.hash = '#/c/' + target;
  });

  // ---- Code copy buttons --------------------------------------------------
  document.addEventListener('click', function (event) {
    var btn = event.target.closest ? event.target.closest('.code-head button') : null;
    if (!btn) return;
    var shell = btn.closest('.code-shell');
    var pre = shell && shell.querySelector('pre');
    var text = pre ? pre.innerText : '';
    function done(ok) {
      btn.textContent = ok ? 'Copied' : 'Select & copy';
      setTimeout(function () { btn.textContent = 'Copy'; }, 1600);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        function () { done(true); },
        function () { legacyCopy(text); done(legacyOk); }
      );
    } else {
      legacyCopy(text);
      done(legacyOk);
    }
  });
  var legacyOk = false;
  function legacyCopy(text) {
    legacyOk = false;
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      legacyOk = document.execCommand('copy');
      document.body.removeChild(ta);
    } catch (e) { /* leave legacyOk false */ }
  }

  // ---- External links leave the file; internal stays put -----------------
  document.addEventListener('click', function (event) {
    var a = event.target.closest ? event.target.closest('a[href]') : null;
    if (!a) return;
    var href = a.getAttribute('href') || '';
    if (href.charAt(0) === '#') return;
    if (/^(https?:|mailto:)/i.test(href)) {
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noreferrer');
    }
  });

  // ---- Theme: follow the OS until the reader chooses one -----------------
  var THEME_KEY = 'forkable-chats/export-theme';
  var SUN_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" ' +
    'stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4.4"/>' +
    '<path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5 5l1.6 1.6M17.4 17.4 19 19M19 5l-1.6 1.6M6.6 17.4 5 19"/></svg>';
  var MOON_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" ' +
    'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M20.6 14.2A8.6 8.6 0 0 1 9.8 3.4a8.6 8.6 0 1 0 10.8 10.8Z"/></svg>';
  var darkEl = document.getElementById('hljs-dark');
  var lightEl = document.getElementById('hljs-light');
  var themeBtn = document.getElementById('theme');
  var chosen = null;
  try { chosen = localStorage.getItem(THEME_KEY); } catch (e) { /* private mode */ }
  if (chosen !== 'dark' && chosen !== 'light') chosen = null;

  function applyTheme(theme, persist) {
    document.documentElement.dataset.theme = theme;
    darkEl.media = theme === 'dark' ? 'all' : 'not all';
    lightEl.media = theme === 'light' ? 'all' : 'not all';
    themeBtn.innerHTML = theme === 'dark' ? SUN_SVG : MOON_SVG;
    themeBtn.setAttribute('aria-label', 'Switch to ' + (theme === 'dark' ? 'light' : 'dark') + ' theme');
    if (persist) {
      try { localStorage.setItem(THEME_KEY, theme); } catch (e) { /* private mode */ }
      chosen = theme;
    }
  }
  themeBtn.addEventListener('click', function () {
    var next = (document.documentElement.dataset.theme || 'dark') === 'dark' ? 'light' : 'dark';
    applyTheme(next, true);
  });
  var media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;
  var followOs = function () { applyTheme(media && media.matches ? 'light' : 'dark', false); };
  if (chosen) applyTheme(chosen, false);
  else {
    followOs();
    if (media && media.addEventListener) {
      media.addEventListener('change', function () { if (!chosen) followOs(); });
    }
  }

  // ---- Outline toggle (small screens) --------------------------------------
  document.getElementById('menu').addEventListener('click', function () {
    document.getElementById('app').classList.toggle('side-open');
  });

  buildOutline();
  route();
})();
`;
