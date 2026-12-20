// MCP client registry. Server definitions come from the web UI per request;
// connections are cached by config hash so a conversation reuses live
// processes/sessions, and idle connections are closed by a periodic sweep.
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

import { namespacedToolName, normalizeServerConfig, stableHash } from './normalize.js';

export class McpRegistry {
  constructor({ defaults, logger = null }) {
    this.defaults = defaults;
    this.logger = logger;
    this.connections = new Map();
    this.connecting = new Map();
    this.sweeper = setInterval(() => this.sweep(), 60_000);
  }

  // Connects (or reuses) every given server and returns per-server status plus
  // the merged tool list. A failing server never aborts the chat: its tools
  // are reported as unavailable and the rest proceed.
  async ensureServers(servers) {
    const configs = servers.map((server) => normalizeServerConfig(server, this.defaults));
    const results = await Promise.allSettled(configs.map((config) => this.ensureServer(config)));

    const statuses = [];
    const tools = [];
    for (let index = 0; index < configs.length; index += 1) {
      const config = configs[index];
      const result = results[index];
      if (result.status === 'rejected') {
        const error = result.reason?.message ?? String(result.reason);
        this.log('warn', `MCP/${config.serverId}: ${error}`);
        statuses.push({
          serverId: config.serverId,
          ok: false,
          error,
          tools: [],
        });
        continue;
      }
      const connection = result.value;
      const serverTools = connection.tools.map((tool) => ({
        name: tool.definition.name,
        description: tool.definition.description ?? '',
      }));
      statuses.push({
        serverId: config.serverId,
        ok: true,
        toolCount: connection.tools.length,
        tools: serverTools,
      });
      tools.push(...connection.tools);
    }
    return { statuses, tools };
  }

  async callTool(tool, args = {}, { signal } = {}) {
    signal?.throwIfAborted();
    const connection = await this.ensureServer(tool.config);
    const call = async (target) => {
      signal?.throwIfAborted();
      target.activeCalls += 1;
      try {
        return await target.client.callTool(
          { name: tool.mcpToolName, arguments: args },
          undefined,
          { signal, timeout: tool.config.toolTimeoutMs },
        );
      } finally {
        target.activeCalls -= 1;
        target.lastUsedAt = Date.now();
      }
    };

    try {
      return await call(connection);
    } catch (error) {
      // Retry only when the connection failed before the request was sent.
      if (error?.message !== 'Not connected') throw error;
      signal?.throwIfAborted();
      if (this.connections.get(connection.key) === connection) {
        this.connections.delete(connection.key);
        await connection.client.close().catch(() => {});
      }
      return call(await this.ensureServer(tool.config));
    }
  }

  async close() {
    clearInterval(this.sweeper);
    await Promise.allSettled(this.connecting.values());
    await Promise.allSettled([...this.connections.values()].map((c) => c.client.close()));
    this.connections.clear();
  }

  async sweep() {
    const now = Date.now();
    for (const [key, connection] of this.connections) {
      if (connection.activeCalls === 0 && now - connection.lastUsedAt >= this.defaults.idleCloseMs) {
        this.log('info', `MCP/${connection.config.serverId}: closing idle connection.`);
        this.connections.delete(key);
        await connection.client.close().catch(() => {});
      }
    }
  }

  async ensureServer(config) {
    const key = stableHash({ ...config, url: config.url?.href });
    const existing = this.connections.get(key);
    if (existing) {
      existing.lastUsedAt = Date.now();
      return existing;
    }

    const pending = this.connecting.get(key);
    if (pending) return pending;

    const opening = this.connectServer(config, key);
    this.connecting.set(key, opening);
    try {
      const connection = await opening;
      this.connections.set(key, connection);
      return connection;
    } finally {
      this.connecting.delete(key);
    }
  }

  async connectServer(config, key) {
    const { client, transportName } = await connectOne(config);
    client.onclose = () => {
      const current = this.connections.get(key);
      if (current && current.client === client) {
        this.connections.delete(key);
      }
    };
    try {
      const listed = await client.listTools({}, { timeout: config.startupTimeoutMs });
      const tools = (listed.tools ?? []).map((tool) => this.toRegistryTool(config, tool));
      return { key, config, client, transportName, tools, activeCalls: 0, lastUsedAt: Date.now() };
    } catch (err) {
      await client.close().catch(() => {});
      throw err;
    }
  }

  toRegistryTool(config, tool) {
    const exposedName = namespacedToolName(config.serverId, tool.name);
    return {
      config,
      mcpToolName: tool.name,
      definition: {
        ...tool,
        name: exposedName,
        description: tool.description ?? '',
        inputSchema: tool.inputSchema ?? { type: 'object', properties: {} },
      },
    };
  }

  log(level, message) {
    this.logger?.[level]?.(message);
  }
}

async function connectOne(config) {
  if (config.transport === 'stdio') {
    const transport = new StdioClientTransport({
      command: config.command,
      args: config.args,
      env: { ...process.env, ...config.env },
      stderr: 'pipe',
    });
    transport.stderr?.on('data', (chunk) => {
      const message = chunk.toString().trim();
      if (message) console.warn(`MCP/${config.serverId}: ${message}`);
    });
    const client = new Client({ name: 'forkable-chats', version: '0.1.0' });
    client.onerror = (error) => console.error(`MCP/${config.serverId}: ${error.message}`);
    try {
      await client.connect(transport, { timeout: config.startupTimeoutMs });
      return { client, transportName: 'stdio' };
    } catch (err) {
      await transport.close().catch(() => {});
      throw new Error(`${config.serverId}: ${err.message}`);
    }
  }

  const attempts = config.transport === 'auto'
    ? ['streamable-http', 'sse']
    : [config.transport];
  const errors = [];
  for (const transportName of attempts) {
    const client = new Client({ name: 'forkable-chats', version: '0.1.0' });
    const transport = newStreamableTransport(config, transportName);
    try {
      await client.connect(transport, { timeout: config.startupTimeoutMs });
      return { client, transportName };
    } catch (err) {
      errors.push(`${transportName}: ${err.message}`);
      await transport.close().catch(() => {});
    }
  }
  throw new Error(`${config.serverId}: ${errors.join('; ')}`);
}

function newStreamableTransport(config, transportName) {
  const requestInit = { headers: config.headers };
  if (transportName === 'sse') {
    return new SSEClientTransport(config.url, { requestInit });
  }
  return new StreamableHTTPClientTransport(config.url, { requestInit });
}
