// Minimal SSE writer for the chat stream. Every event is a single JSON
// `data:` frame; comments (`: ping`) keep idle connections warm during long
// MCP tool executions.
export function createSseWriter(res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders?.();

  let closed = false;
  return {
    send(event) {
      if (closed || !res.writable) return false;
      try {
        res.write(`data: ${JSON.stringify(event)}\n\n`);
        return true;
      } catch {
        return false;
      }
    },
    ping() {
      if (closed || !res.writable) return;
      try {
        res.write(': ping\n\n');
      } catch {
        // Connection is gone; the close handler will clean up.
      }
    },
    close() {
      if (closed) return;
      closed = true;
      res.end();
    },
  };
}
