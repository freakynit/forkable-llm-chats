import express from 'express';

import { loadConfig } from './config.js';
import { openConversationStore } from './conversations.js';
import { McpRegistry } from './mcp/registry.js';
import { mountApp } from './routes.js';

async function main() {
  const config = loadConfig();
  const conversations = openConversationStore();
  const mcpRegistry = new McpRegistry({ defaults: config.mcp });

  const app = express();
  await mountApp({ app, config, mcpRegistry, conversations });

  const server = app.listen(config.port, config.host, () => {
    const { address, family, port } = server.address();
    const host = family === 'IPv6' ? `[${address}]` : address;
    console.log(`forkable-chats server listening on http://${host}:${port}`);
  });

  const shutdown = () => {
    if (!server.listening) return;
    server.close(() => {
      conversations.close();
      mcpRegistry.close().finally(() => process.exit(0));
    });
    server.closeAllConnections();
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
