// Request validation. The client owns the LLM/MCP configuration (saved in its
// localStorage), so requests carry that configuration and we only check that
// it is well-formed before using it.
import { z } from 'zod';

const MCP_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

export const LlmConfigSchema = z.object({
  baseUrl: z.string().url(),
  apiKey: z.string().optional().default(''),
  model: z.string().min(1),
  // Provider-specific reasoning levels (low/medium/high/...) pass through
  // untouched; the client restricts the choice per model.
  reasoningEffort: z.string().min(1).max(32).nullable().optional(),
});

export const McpServerSchema = z.discriminatedUnion('type', [
  z.object({
    id: z.string().regex(MCP_ID),
    type: z.literal('stdio'),
    command: z.string().min(1),
    args: z.array(z.string()).optional().default([]),
    env: z.record(z.string()).optional().default({}),
  }),
  z.object({
    id: z.string().regex(MCP_ID),
    type: z.literal('http'),
    url: z.string().url(),
    headers: z.record(z.string()).optional().default({}),
    transport: z.enum(['auto', 'streamable-http', 'sse']).optional().default('auto'),
  }),
]);

const ToolCallSchema = z.object({
  id: z.string().min(1),
  type: z.literal('function'),
  function: z.object({
    name: z.string().min(1),
    arguments: z.string(),
  }),
});

export const ChatMessageSchema = z.union([
  z.object({
    role: z.literal('user'),
    content: z.string().min(1),
  }),
  z.object({
    role: z.literal('assistant'),
    content: z.string().nullable().optional(),
    tool_calls: z.array(ToolCallSchema).optional(),
  }),
  z.object({
    role: z.literal('tool'),
    tool_call_id: z.string().min(1),
    content: z.string(),
  }),
]);

export const ChatRequestSchema = z.object({
  llm: LlmConfigSchema,
  systemPrompt: z.string().optional(),
  messages: z.array(ChatMessageSchema).min(1),
  mcpServers: z.array(McpServerSchema).optional().default([]),
  // Stable per-conversation id. OpenCode's gateway requires it as the
  // x-opencode-session header value; other providers ignore it.
  sessionId: z.string().min(1).max(128).optional(),
});

export const ModelsRequestSchema = z.object({
  baseUrl: z.string().url(),
  apiKey: z.string().optional().default(''),
});

export const McpToolsRequestSchema = z.object({
  servers: z.array(McpServerSchema).min(1),
});

const ConversationNodeSchema = z.object({
  id: z.string().uuid(),
  parentId: z.string().uuid().nullable(),
  children: z.array(z.string().uuid()),
  role: z.enum(['user', 'assistant']),
  content: z.string(),
  createdAt: z.number().finite(),
}).passthrough();

const ConversationSchema = z.object({
  id: z.string().uuid(),
  title: z.string(),
  nodes: z.record(z.string().uuid(), ConversationNodeSchema),
  activeLeafId: z.string().uuid().nullable(),
  mcpDisabledIds: z.array(z.unknown()).optional(),
  createdAt: z.number().finite(),
  updatedAt: z.number().int().nonnegative(),
}).passthrough();

export const ConversationsRequestSchema = z.object({
  conversations: z.array(ConversationSchema).min(1),
});
