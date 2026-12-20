// Immutable state transitions for the conversations array.
import { subtreeIds } from './tree.js';

export function upsertNode(state, convId, node, { setActive = true } = {}) {
  return state.map((conv) => {
    if (conv.id !== convId) return conv;
    const nodes = { ...conv.nodes, [node.id]: node };
    if (node.parentId && nodes[node.parentId]) {
      const parent = nodes[node.parentId];
      nodes[node.parentId] = { ...parent, children: [...parent.children, node.id] };
    }
    return {
      ...conv,
      nodes,
      activeLeafId: setActive ? node.id : conv.activeLeafId,
      updatedAt: Date.now(),
    };
  });
}

export function patchNode(state, convId, nodeId, patch) {
  return state.map((conv) => {
    if (conv.id !== convId) return conv;
    const node = conv.nodes[nodeId];
    if (!node) return conv;
    return {
      ...conv,
      nodes: { ...conv.nodes, [nodeId]: { ...node, ...patch(node) } },
      updatedAt: Date.now(),
    };
  });
}

export function setActiveLeaf(state, convId, leafId) {
  return state.map((conv) =>
    conv.id === convId ? { ...conv, activeLeafId: leafId, updatedAt: Date.now() } : conv,
  );
}

export function patchConversation(state, convId, patch) {
  return state.map((conv) => (conv.id === convId ? { ...conv, ...patch } : conv));
}

// Flips one MCP server id in the conversation's per-chat disabled list.
export function toggleMcpServer(state, convId, serverId) {
  return state.map((conv) => {
    if (conv.id !== convId) return conv;
    const list = conv.mcpDisabledIds ?? [];
    const next = list.includes(serverId)
      ? list.filter((id) => id !== serverId)
      : [...list, serverId];
    return { ...conv, mcpDisabledIds: next, updatedAt: Date.now() };
  });
}

// Deletes one card together with its whole subtree (children keep their
// links to a removed parent otherwise). The parent's children list drops
// the card, and the active leaf moves to the surviving parent — or to the
// conversation start when a root was deleted.
export function deleteNode(state, convId, nodeId) {
  return state.map((conv) => {
    if (conv.id !== convId) return conv;
    const node = conv.nodes[nodeId];
    if (!node) return conv;

    const doomed = new Set(subtreeIds(conv.nodes, nodeId));
    const nodes = {};
    for (const [id, survivor] of Object.entries(conv.nodes)) {
      if (!doomed.has(id)) nodes[id] = survivor;
    }
    if (node.parentId && nodes[node.parentId]) {
      const parent = nodes[node.parentId];
      nodes[node.parentId] = {
        ...parent,
        children: parent.children.filter((id) => id !== nodeId),
      };
    }
    const activeLeafId = doomed.has(conv.activeLeafId)
      ? (nodes[node.parentId] ? node.parentId : null)
      : conv.activeLeafId;

    return { ...conv, nodes, activeLeafId, updatedAt: Date.now() };
  });
}
