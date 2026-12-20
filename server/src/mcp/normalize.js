// Normalization for MCP server configs that arrive from the web UI, plus the
// namespaced tool-name scheme (`serverId__tool`) that keeps tool names unique
// across servers and acceptable to OpenAI-compatible providers.
export const MAX_TOOL_NAME_LENGTH = 64;
const TOOL_NAME = /^[A-Za-z0-9_-]+$/;

export function normalizeServerConfig(server, defaults) {
  if (server.type === 'stdio') {
    return {
      serverId: server.id,
      transport: 'stdio',
      command: server.command,
      args: [...server.args],
      env: { ...server.env },
      startupTimeoutMs: defaults.startupTimeoutMs,
      toolTimeoutMs: defaults.toolTimeoutMs,
    };
  }

  let url;
  try {
    url = new URL(server.url);
  } catch (err) {
    throw new Error(`Invalid URL for MCP server "${server.id}": ${err.message}`);
  }
  return {
    serverId: server.id,
    transport: server.transport ?? 'auto',
    url,
    headers: { ...server.headers },
    startupTimeoutMs: defaults.startupTimeoutMs,
    toolTimeoutMs: defaults.toolTimeoutMs,
  };
}

export function namespacedToolName(serverId, toolName) {
  if (typeof toolName !== 'string' || !TOOL_NAME.test(toolName)) {
    throw new Error(
      `MCP server "${serverId}" exposed invalid tool name "${toolName}". Tool names may only contain letters, numbers, underscores, and hyphens.`,
    );
  }
  const name = `${serverId}__${toolName}`;
  if (name.length > MAX_TOOL_NAME_LENGTH) {
    throw new Error(
      `Namespaced MCP tool "${name}" exceeds the ${MAX_TOOL_NAME_LENGTH}-character provider limit.`,
    );
  }
  return name;
}

// Stable identity for a server config so connections can be reused across
// chat requests while still picking up edits made in the settings UI.
export function stableHash(value) {
  const sorted = sortValue(value);
  return JSON.stringify(sorted);
}

function sortValue(value) {
  if (Array.isArray(value)) return value.map(sortValue);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, item]) => [key, sortValue(item)]),
    );
  }
  return value;
}
