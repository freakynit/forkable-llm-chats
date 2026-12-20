// Conversion between the internal MCP server list (the array form stored in
// localStorage and sent to the backend) and the "mcpServers" JSON block shown
// in Settings — the same shape used by Claude Desktop and nano-rag configs:
//
//   {
//     "mcpServers": {
//       "weather": { "command": "npx", "args": ["-y", "server-weather"] },
//       "remote": { "url": "https://mcp.example.com/mcp", "transport": "sse" }
//     }
//   }
//
// Parsing is lenient like nano-rag's loader (the wrapper key may be
// "mcpServers", "servers", or omitted) but validation is strict: every error
// names the offending `mcpServers.<id>.<field>`. Unknown fields are ignored so
// configs carrying nano-rag-only keys (cwd, required, timeouts) still apply.
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const HTTP_TRANSPORTS = ['auto', 'streamable-http', 'sse'];

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function stringRecord(value, where) {
  if (value === undefined || value === null) return {};
  if (!isPlainObject(value)) {
    throw new Error(`${where} must be an object of string values.`);
  }
  const out = {};
  for (const [key, item] of Object.entries(value)) {
    if (typeof item !== 'string') {
      throw new Error(`${where}.${key} must be a string.`);
    }
    out[key] = item;
  }
  return out;
}

function stringArray(value, where) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    throw new Error(`${where} must be an array of strings.`);
  }
  return value.map((item, index) => {
    if (typeof item !== 'string') {
      throw new Error(`${where}[${index}] must be a string.`);
    }
    return item;
  });
}

function parseServer(id, value) {
  if (!ID_PATTERN.test(id)) {
    throw new Error(
      `Server id "${id}" is invalid: use letters, numbers, _ or -; it must start alphanumeric and be at most 64 characters.`,
    );
  }
  if (!isPlainObject(value)) {
    throw new Error(`mcpServers.${id} must be a JSON object.`);
  }

  const command = typeof value.command === 'string' ? value.command.trim() : '';
  const url = typeof value.url === 'string' ? value.url.trim() : '';
  if (command && url) {
    throw new Error(`mcpServers.${id}: define either "command" or "url", not both.`);
  }
  if (!command && !url) {
    throw new Error(`mcpServers.${id}: define "command" (stdio) or "url" (http).`);
  }

  if (command) {
    if (value.transport !== undefined && value.transport !== 'stdio') {
      throw new Error(`mcpServers.${id}: "transport" must be "stdio" for a command server.`);
    }
    return {
      id,
      type: 'stdio',
      command,
      args: stringArray(value.args, `mcpServers.${id}.args`),
      env: stringRecord(value.env, `mcpServers.${id}.env`),
      enabled: value.enabled !== false,
    };
  }

  const transport = value.transport ?? 'auto';
  if (!HTTP_TRANSPORTS.includes(transport)) {
    throw new Error(`mcpServers.${id}.transport must be "auto", "streamable-http", or "sse".`);
  }
  let parsedUrl;
  try {
    parsedUrl = new URL(url);
  } catch {
    throw new Error(`mcpServers.${id}.url is not a valid URL.`);
  }
  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    throw new Error(`mcpServers.${id}.url must start with http:// or https://.`);
  }
  return {
    id,
    type: 'http',
    url,
    headers: stringRecord(value.headers, `mcpServers.${id}.headers`),
    transport,
    enabled: value.enabled !== false,
  };
}

// Parses an mcpServers JSON block into the internal server array. Throws a
// descriptive Error on any problem; never returns a partial list.
export function parseMcpServers(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    throw new Error(`Invalid JSON: ${err.message}`);
  }
  if (!isPlainObject(parsed)) {
    throw new Error('Top level must be a JSON object, e.g. { "mcpServers": { … } }.');
  }

  const map = parsed.mcpServers ?? parsed.servers ?? parsed;
  if (!isPlainObject(map)) {
    throw new Error('"mcpServers" must be a JSON object mapping server ids to configs.');
  }

  const servers = [];
  for (const [id, value] of Object.entries(map)) {
    servers.push(parseServer(id, value));
  }
  return servers;
}

// Serializes the internal server array back into a canonical, pretty-printed
// { "mcpServers": { … } } block. Empty fields and defaults are omitted; only
// an explicitly disabled server carries "enabled": false.
export function serializeMcpServers(servers) {
  const map = {};
  for (const server of servers ?? []) {
    if (server.type === 'stdio') {
      map[server.id] = {
        command: server.command,
        ...((server.args ?? []).length > 0 ? { args: server.args } : {}),
        ...(Object.keys(server.env ?? {}).length > 0 ? { env: server.env } : {}),
        ...(server.enabled === false ? { enabled: false } : {}),
      };
    } else {
      map[server.id] = {
        url: server.url,
        ...(Object.keys(server.headers ?? {}).length > 0 ? { headers: server.headers } : {}),
        ...(server.transport && server.transport !== 'auto' ? { transport: server.transport } : {}),
        ...(server.enabled === false ? { enabled: false } : {}),
      };
    }
  }
  return JSON.stringify({ mcpServers: map }, null, 2);
}
