// Pure helpers over the conversation tree. A conversation is
// { nodes: {id -> node}, activeLeafId }; the visible transcript is the path
// from the first node down to the active leaf.
export function createNode({ role, parentId = null, content = '', model = null }) {
  return {
    id: crypto.randomUUID(),
    parentId,
    role,
    content,
    reasoning: '',
    // Completed earlier segments of a tool-using reply: the interim text
    // streamed before tool calls ran, plus those calls. Never rendered —
    // the card shows only the final segment — but replayed into history.
    segments: [],
    toolCalls: [],
    notices: [],
    model,
    error: null,
    createdAt: Date.now(),
    children: [],
  };
}

export function createConversation() {
  return {
    id: crypto.randomUUID(),
    title: 'New chat',
    nodes: {},
    activeLeafId: null,
    // MCP server ids disabled for this chat only (Settings stays the source
    // of truth for the configured list; missing means "all available").
    mcpDisabledIds: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

// Returns the node chain from the first root down to `leafId`, inclusive.
export function visiblePath(nodes, leafId) {
  const path = [];
  let id = leafId;
  while (id) {
    const node = nodes[id];
    if (!node) break;
    path.unshift(node);
    id = node.parentId;
  }
  return path;
}

// Deepest node reached by always following the first child.
export function tipOf(nodes, nodeId) {
  let node = nodes[nodeId];
  while (node?.children?.length) {
    node = nodes[node.children[0]];
  }
  return node?.id ?? null;
}

// All ids from `nodeId` down (inclusive), depth-first. Used to size up a
// card deletion (confirm dialog) and to perform it (deleteNode).
export function subtreeIds(nodes, nodeId) {
  const ids = [];
  const walk = (id) => {
    const node = nodes[id];
    if (!node) return;
    ids.push(id);
    for (const childId of node.children ?? []) walk(childId);
  };
  walk(nodeId);
  return ids;
}

// Converts a node chain into OpenAI-compatible messages. A tool-using
// reply is one node: its `segments` (interim text + the tool calls they
// triggered) are replayed as their own assistant + tool pairs in order,
// then the node's own fields form the final segment. Placeholder nodes
// (aborted before any output) are skipped.
export function flattenMessages(path, systemPrompt) {
  const messages = [];
  if (systemPrompt?.trim()) {
    messages.push({ role: 'system', content: systemPrompt.trim() });
  }
  for (const node of path) {
    if (node.role === 'user') {
      messages.push({ role: 'user', content: node.content });
      continue;
    }
    for (const segment of node.segments ?? []) {
      pushAssistantSegment(messages, segment);
    }
    pushAssistantSegment(messages, node);
  }
  return messages;
}

function pushAssistantSegment(messages, segment) {
  const toolCalls = (segment.toolCalls ?? []).filter((call) => call.id);
  const hasContent = typeof segment.content === 'string' && segment.content.trim() !== '';
  if (!hasContent && toolCalls.length === 0) return;

  messages.push({
    role: 'assistant',
    content: hasContent ? segment.content : null,
    ...(toolCalls.length > 0
      ? {
          tool_calls: toolCalls.map((call) => ({
            id: call.id,
            type: 'function',
            function: { name: call.name, arguments: call.argsJson ?? '{}' },
          })),
        }
      : {}),
  });
  for (const call of toolCalls) {
    messages.push({ role: 'tool', tool_call_id: call.id, content: call.result?.text ?? '' });
  }
}
