// JSON import/export of conversations. Exports are self-describing files:
//
//   {
//     "format": "forkable-chats/export",
//     "version": 1,
//     "exportedAt": "2026-11-21T…",
//     "includeToolCalls": true,
//     "conversations": [ /* Conversation, PROJECT.md §4.3 */ ]
//   }
//
// `includeToolCalls: false` strips `segments` and `toolCalls` from every
// node — a clean transcript (cards keep their message text). Imports accept
// both flavors plus a raw `{ conversations: […] }` (localStorage shape):
// every conversation is rebuilt with fresh ids and reconciled parent/child
// links, so a hand-edited or partial file cannot corrupt tree invariants.
import { tipOf } from './state/tree.js';

export const EXPORT_FORMAT = 'forkable-chats/export';
export const EXPORT_VERSION = 1;

// Builds the download payload for the selected conversation ids.
export function buildExportPayload(conversations, ids, includeToolCalls) {
  const selected = new Set(ids);
  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    includeToolCalls,
    conversations: conversations
      .filter((conv) => selected.has(conv.id))
      .map((conv) => (includeToolCalls ? conv : stripToolData(conv))),
  };
}

// Tool data lives in two places per node: the completed `segments` (interim
// notes + the calls they triggered) and the current segment's `toolCalls`.
// Without them a reply keeps only its final message text.
function stripToolData(conv) {
  const nodes = {};
  for (const [id, node] of Object.entries(conv.nodes ?? {})) {
    nodes[id] = { ...node, segments: [], toolCalls: [] };
  }
  return { ...conv, nodes };
}

// Parses import text. Throws a user-facing Error on anything unreadable.
// Returns { conversations, includeToolCalls } where includeToolCalls is
// null when the file does not say (bare array / raw storage shape).
export function parseImport(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('The file is not valid JSON.');
  }
  const list = Array.isArray(parsed) ? parsed : parsed?.conversations;
  if (!Array.isArray(list)) {
    throw new Error('Unrecognized file — expected a Forkable Chats JSON export.');
  }

  const conversations = list
    .filter((conv) => conv?.nodes && typeof conv.nodes === 'object')
    .map(remapConversation)
    .filter(Boolean);
  if (conversations.length === 0) {
    throw new Error('No readable conversations in this file.');
  }
  return {
    conversations,
    includeToolCalls: typeof parsed?.includeToolCalls === 'boolean' ? parsed.includeToolCalls : null,
  };
}

// Rebuilds one imported conversation with fresh ids and fills in missing
// node fields, including tool data omitted by some exports.
function remapConversation(conv) {
  const entries = Object.entries(conv.nodes);
  const idMap = new Map();
  for (const [oldId, node] of entries) {
    if (node && typeof node === 'object') idMap.set(oldId, crypto.randomUUID());
  }
  if (idMap.size === 0 && entries.length > 0) return null;

  const nodes = {};
  for (const [oldId, raw] of entries) {
    const id = idMap.get(oldId);
    if (!id) continue;
    nodes[id] = {
      id,
      parentId: idMap.get(raw.parentId) ?? null,
      role: raw.role === 'user' ? 'user' : 'assistant',
      content: typeof raw.content === 'string' ? raw.content : '',
      reasoning: typeof raw.reasoning === 'string' ? raw.reasoning : '',
      segments: Array.isArray(raw.segments) ? raw.segments.map(normalizeSegment).filter(Boolean) : [],
      toolCalls: Array.isArray(raw.toolCalls) ? raw.toolCalls.map(normalizeToolCall).filter(Boolean) : [],
      notices: Array.isArray(raw.notices) ? raw.notices : [],
      model: typeof raw.model === 'string' ? raw.model : null,
      error: typeof raw.error === 'string' ? raw.error : null,
      createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now(),
      children: (Array.isArray(raw.children) ? raw.children : [])
        .map((childId) => idMap.get(childId))
        .filter(Boolean),
    };
  }
  reconcileTree(nodes);

  const roots = Object.values(nodes)
    .filter((node) => !node.parentId)
    .sort((a, b) => a.createdAt - b.createdAt);
  const defaultLeafId = roots[0] ? tipOf(nodes, roots[0].id) : null;
  const activeLeafId = conv.activeLeafId === null
    ? null
    : (idMap.get(conv.activeLeafId) ?? defaultLeafId);

  return {
    id: crypto.randomUUID(),
    title: typeof conv.title === 'string' && conv.title.trim() ? conv.title : 'Imported chat',
    nodes,
    activeLeafId,
    mcpDisabledIds: Array.isArray(conv.mcpDisabledIds) ? [...conv.mcpDisabledIds] : [],
    createdAt: Number.isFinite(conv.createdAt) ? conv.createdAt : Date.now(),
    updatedAt: Date.now(),
  };
}

function normalizeSegment(raw) {
  if (!raw || typeof raw !== 'object') return null;
  return {
    content: typeof raw.content === 'string' ? raw.content : '',
    reasoning: typeof raw.reasoning === 'string' ? raw.reasoning : '',
    toolCalls: Array.isArray(raw.toolCalls) ? raw.toolCalls.map(normalizeToolCall).filter(Boolean) : [],
  };
}

function normalizeToolCall(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || typeof raw.name !== 'string') {
    return null;
  }
  return {
    id: raw.id,
    name: raw.name,
    argsJson: typeof raw.argsJson === 'string' ? raw.argsJson : '{}',
    result: normalizeToolResult(raw.result),
  };
}

function normalizeToolResult(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.text !== 'string') return null;
  return {
    isError: Boolean(raw.isError),
    text: raw.text,
    durationMs: typeof raw.durationMs === 'number' ? raw.durationMs : 0,
  };
}

// Repairs imported parent/child links so the tree invariants hold (every
// child listed by its parent and pointing back; every node reachable from
// a root). Declared children order is kept; kids a parent forgot to list
// are appended; anything stuck in a parent-cycle is detached and becomes
// its own root rather than looping the canvas forever.
function reconcileTree(nodes) {
  for (const node of Object.values(nodes)) {
    node.children = [...new Set(node.children)].filter((id) => nodes[id]?.parentId === node.id);
  }
  const unlisted = Object.values(nodes)
    .filter((node) => node.parentId && nodes[node.parentId] && !nodes[node.parentId].children.includes(node.id))
    .sort((a, b) => a.createdAt - b.createdAt);
  for (const node of unlisted) nodes[node.parentId].children.push(node.id);

  for (let round = 0; round < 10; round += 1) {
    const rooted = new Set(
      Object.values(nodes)
        .filter((node) => !node.parentId || !nodes[node.parentId])
        .map((node) => node.id),
    );
    let grew = true;
    while (grew) {
      grew = false;
      for (const node of Object.values(nodes)) {
        if (rooted.has(node.id)) continue;
        if (node.parentId && rooted.has(node.parentId)) {
          rooted.add(node.id);
          grew = true;
        }
      }
    }
    const stuck = Object.values(nodes).filter((node) => !rooted.has(node.id));
    if (stuck.length === 0) return;
    for (const node of stuck) {
      nodes[node.parentId].children = nodes[node.parentId].children.filter((id) => id !== node.id);
      node.parentId = null;
    }
  }
}

// Serializes `payload` and triggers a download of `filename`.
export function downloadJson(filename, payload) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
