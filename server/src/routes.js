// API surface:
//   POST /api/chat       — SSE stream; body carries LLM config, transcript,
//                          and the MCP server definitions to expose as tools.
//   POST /api/models     — model discovery via GET {baseUrl}/models.
//   POST /api/mcp/tools  — connect to MCP servers and list their tools.
//   /api/conversations — list, add, update, and delete saved chat trees.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';

import { ApiError, errorMiddleware, route } from './errors.js';
import { discoverModels } from './llm/models.js';
import { createChatHandler } from './services/chatService.js';
import {
  ChatRequestSchema,
  ConversationsRequestSchema,
  McpToolsRequestSchema,
  ModelsRequestSchema,
} from './validation.js';

function parseBody(schema, req) {
  const result = schema.safeParse(req.body);
  if (!result.success) {
    const issue = result.error.issues[0];
    const where = issue.path.length > 0 ? `${issue.path.join('.')}: ` : '';
    throw new ApiError(400, `${where}${issue.message}`);
  }
  return result.data;
}

export function createApiRouter({ config, mcpRegistry, conversations }) {
  const router = express.Router();
  const conversationJson = express.json({ limit: '64mb' });

  router.get('/conversations', (_req, res) => {
    res.set('Cache-Control', 'no-store').json({ conversations: conversations.list() });
  });

  router.post('/conversations', conversationJson, (req, res) => {
    conversations.add(parseBody(ConversationsRequestSchema, req).conversations);
    res.sendStatus(204);
  });

  router.patch('/conversations', conversationJson, (req, res) => {
    conversations.save(parseBody(ConversationsRequestSchema, req).conversations);
    res.sendStatus(204);
  });

  router.delete('/conversations/:id', (req, res) => {
    conversations.remove(req.params.id);
    res.sendStatus(204);
  });

  router.use(express.json({ limit: '4mb' }));

  router.post('/chat', (req, res, next) => {
    try {
      const body = parseBody(ChatRequestSchema, req);
      createChatHandler({ config, mcpRegistry })(req, res, body);
    } catch (err) {
      next(err);
    }
  });

  router.post('/models', route(async (req, res) => {
    const body = parseBody(ModelsRequestSchema, req);
    const models = await discoverModels(body);
    res.json({ models });
  }));

  router.post('/mcp/tools', route(async (req, res) => {
    const body = parseBody(McpToolsRequestSchema, req);
    const { statuses } = await mcpRegistry.ensureServers(body.servers);
    res.json({ servers: statuses });
  }));

  return router;
}

export async function mountApp({ app, config, mcpRegistry, conversations }) {
  app.use('/api', createApiRouter({ config, mcpRegistry, conversations }));

  // Serve the built client (npm run build) for single-command production use.
  const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../client/dist');
  if (fs.existsSync(dist)) {
    app.use(express.static(dist));
    app.get(/^\/(?!api\/).*/, (_req, res) => {
      res.sendFile(path.join(dist, 'index.html'));
    });
  }

  app.use((_req, res) => {
    res.status(404).json({ error: { message: 'Not found.', status: 404 } });
  });
  app.use(errorMiddleware);
  return app;
}
