// Example stdio MCP server, handy as a template for the Settings -> MCP
// Servers tab (or to poke at the tool loop while developing):
//   command: node
//   args:    [path to this file]
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';

const server = new McpServer({ name: 'demo-tools', version: '1.0.0' });

server.tool(
  'current_time',
  'Returns the current date and time in ISO-8601 (UTC).',
  {},
  async () => ({
    content: [{ type: 'text', text: new Date().toISOString() }],
  }),
);

server.tool(
  'echo',
  'Echoes the provided message back, prefixed with "Echo:".',
  { message: z.string().describe('Text to echo back') },
  async ({ message }) => ({
    content: [{ type: 'text', text: `Echo: ${message}` }],
  }),
);

await server.connect(new StdioServerTransport());
