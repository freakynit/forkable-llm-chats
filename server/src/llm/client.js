// Cached OpenAI SDK client factory. Any OpenAI-compatible provider works by
// pointing baseUrl at its /v1 endpoint; the key is supplied per request from
// the web UI.
import { randomUUID } from 'node:crypto';
import OpenAI from 'openai';

const DEFAULT_TIMEOUT_MS = 600_000;
const PROVIDER_RETRIES = 2;
// Gateways aimed at coding-agent traffic (OpenCode Go) ask clients to
// identify with their own user agent instead of a generic SDK name.
const USER_AGENT = 'forkable-chats/0.1 (openai-compatible chat client)';

const clientCache = new Map();

export function makeClient({ baseUrl, apiKey }) {
  const key = `${baseUrl}\u0000${apiKey ?? ''}`;
  let client = clientCache.get(key);
  if (!client) {
    client = new OpenAI({
      baseURL: baseUrl,
      apiKey: apiKey || 'unused',
      timeout: DEFAULT_TIMEOUT_MS,
      // Built-in retry for 408/409/429/5xx and connection errors.
      maxRetries: PROVIDER_RETRIES,
      defaultHeaders: { 'User-Agent': USER_AGENT },
    });
    clientCache.set(key, client);
  }
  return client;
}

// OpenCode's gateway (opencode.ai hosts) optimizes routing and prompt caching
// per conversation and rejects chat requests without a session header; every
// other provider gets an empty set.
export function sessionHeadersFor(baseUrl, sessionId) {
  let host;
  try {
    host = new URL(baseUrl).hostname;
  } catch {
    return {};
  }
  if (host !== 'opencode.ai' && !host.endsWith('.opencode.ai')) return {};
  return { 'x-opencode-session': sessionId || randomUUID() };
}
