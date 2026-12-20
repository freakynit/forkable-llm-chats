// Thin transport layer over the server API. The chat stream is consumed as
// SSE; every other call uses ordinary HTTP. Errors always surface as Error
// objects carrying the server's message.

async function requestJson(path, { method = 'GET', body, signal } = {}) {
  const options = { method, signal };
  if (body !== undefined) {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(body);
  }
  const res = await fetch(path, options);
  if (res.status === 204) return;
  const payload = await parseBody(res);
  if (!res.ok) {
    throw new Error(payload?.error?.message || `Request failed (${res.status}).`);
  }
  if (payload === null) throw new Error('The server returned an invalid JSON response.');
  return payload;
}

async function parseBody(res) {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

export function discoverModels({ baseUrl, apiKey }) {
  return requestJson('/api/models', { method: 'POST', body: { baseUrl, apiKey } });
}

export function listMcpTools(servers) {
  return requestJson('/api/mcp/tools', { method: 'POST', body: { servers } });
}

export async function fetchConversations(signal) {
  const payload = await requestJson('/api/conversations', { signal });
  if (!Array.isArray(payload?.conversations)) {
    throw new Error('The server returned an invalid conversation list.');
  }
  return payload.conversations;
}

export function createConversations(conversations, signal) {
  return requestJson('/api/conversations', { method: 'POST', body: { conversations }, signal });
}

export function saveConversations(conversations, signal) {
  return requestJson('/api/conversations', { method: 'PATCH', body: { conversations }, signal });
}

export function removeConversation(id) {
  return requestJson(`/api/conversations/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function streamChat(payload, { signal, onEvent } = {}) {
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });

  if (!res.ok) {
    const payload = await parseBody(res);
    throw new Error(payload?.error?.message || `Chat request failed (${res.status}).`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let boundary;
    while ((boundary = buffer.indexOf('\n\n')) !== -1) {
      const block = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);
      for (const line of block.split('\n')) {
        if (!line.startsWith('data:')) continue;
        const text = line.slice(5).trim();
        if (!text) continue;
        try {
          onEvent?.(JSON.parse(text));
        } catch {
          // Skip malformed frames; the stream is append-only.
        }
      }
    }
  }
}
