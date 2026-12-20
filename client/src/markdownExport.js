// Active-branch transcript helpers: the visible path (root → active leaf)
// as a Markdown document for docs/code, plus a rough token estimate of
// the same text. Unlike transfer.js / htmlExport.js (whole-tree file
// exports), these work on one branch — the `visiblePath()` chain — so the
// clipboard gets exactly the transcript the active card continues from.

// Rough chars-per-token heuristic. Providers tokenize differently, so the
// top bar presents the number as an estimate, not a measurement.
const CHARS_PER_TOKEN = 4;

// Renders `path` (a visiblePath() result) as a Markdown transcript.
// Message content is already Markdown, so it is passed through verbatim
// under one role heading per node; empty nodes (aborted placeholders)
// are skipped, and a node that died with a provider error keeps a
// blockquote note instead of silently disappearing.
export function pathToMarkdown(path, { title } = {}) {
  const blocks = [];
  if (typeof title === 'string' && title.trim()) {
    blocks.push(`# ${title.trim()}`);
  }
  for (const node of path ?? []) {
    const content = typeof node.content === 'string' ? node.content.trim() : '';
    const error = typeof node.error === 'string' ? node.error.trim() : '';
    if (!content && !error) continue;
    blocks.push(node.role === 'user' ? '## User' : assistantHeading(node));
    if (content) blocks.push(content);
    if (error) blocks.push(`> Error: ${error}`);
  }
  return `${blocks.join('\n\n')}\n`;
}

function assistantHeading(node) {
  return typeof node.model === 'string' && node.model ? `## Assistant — ${node.model}` : '## Assistant';
}

// Rough token count of what the active branch would send as history: each
// node's content, its stashed tool-loop segments, and the tool calls'
// arguments + result texts (often the heaviest part of a branch).
export function estimatePathTokens(path) {
  let chars = 0;
  for (const node of path ?? []) {
    chars += textLength(node.content);
    for (const segment of node.segments ?? []) {
      chars += textLength(segment.content);
      chars += toolCallChars(segment.toolCalls);
    }
    chars += toolCallChars(node.toolCalls);
  }
  return Math.ceil(chars / CHARS_PER_TOKEN);
}

function toolCallChars(calls) {
  let chars = 0;
  for (const call of calls ?? []) {
    chars += textLength(call.argsJson);
    chars += textLength(call.result?.text);
  }
  return chars;
}

function textLength(text) {
  return typeof text === 'string' ? text.length : 0;
}

// Compact form for the top bar: 950 → "950", 1234 → "1.2k", 200000 → "200k".
export function formatTokenCount(tokens) {
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1)}M`;
  if (tokens >= 10_000) return `${Math.round(tokens / 1_000)}k`;
  if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(1)}k`;
  return String(tokens);
}
