// Loads the optional server-level config from config.json. Everything
// user-specific (LLM credentials, models, MCP servers) is configured in the
// web UI and kept in browser localStorage; this file only tunes the server.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const DEFAULTS = {
  host: '127.0.0.1',
  port: 3001,
  mcp: {
    startupTimeoutMs: 15_000,
    toolTimeoutMs: 60_000,
    idleCloseMs: 300_000,
  },
  chat: {
    maxToolLoops: 8,
    maxStreamRetries: 3,
  },
};

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function merge(defaults, override) {
  const merged = { ...defaults };
  for (const [key, value] of Object.entries(override ?? {})) {
    if (isPlainObject(defaults[key]) && isPlainObject(value)) {
      merged[key] = merge(defaults[key], value);
    } else if (value !== undefined) {
      merged[key] = value;
    }
  }
  return merged;
}

function validate(config) {
  const { host, port, mcp, chat } = config;
  const positive = (value, name) => {
    if (!Number.isInteger(value) || value <= 0) {
      throw new Error(`config: ${name} must be a positive integer.`);
    }
  };
  if (typeof host !== 'string' || !host.trim()) {
    throw new Error('config: host must be a non-empty string.');
  }
  positive(port, 'port');
  positive(mcp.startupTimeoutMs, 'mcp.startupTimeoutMs');
  positive(mcp.toolTimeoutMs, 'mcp.toolTimeoutMs');
  positive(mcp.idleCloseMs, 'mcp.idleCloseMs');
  positive(chat.maxToolLoops, 'chat.maxToolLoops');
  positive(chat.maxStreamRetries, 'chat.maxStreamRetries');
  return config;
}

export function loadConfig({ configPath } = {}) {
  const file = configPath ?? path.join(rootDir, 'config.json');
  let parsed = {};
  if (fs.existsSync(file)) {
    try {
      parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (err) {
      throw new Error(`Unable to parse ${file}: ${err.message}`);
    }
    if (!isPlainObject(parsed)) {
      throw new Error(`${file} must contain a JSON object.`);
    }
  }
  return validate(merge(DEFAULTS, parsed));
}
