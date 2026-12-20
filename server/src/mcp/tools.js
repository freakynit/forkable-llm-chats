// Bridges MCP tools into the OpenAI chat-completions tool format and turns
// MCP CallToolResults back into readable `role: tool` message content.
export function toOpenAiToolDefinition(tool) {
  return {
    type: 'function',
    function: {
      name: tool.definition.name,
      description: tool.definition.description ?? '',
      parameters: tool.definition.inputSchema ?? { type: 'object', properties: {} },
    },
  };
}

export function toolResultText(result) {
  if (result === undefined || result === null) return '';
  const blocks = Array.isArray(result.content) ? result.content : [];
  const text = blocks
    .filter((block) => block?.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text)
    .join('\n')
    .trim();
  if (text) return text;
  if (result.structuredContent !== undefined) {
    return JSON.stringify(result.structuredContent, null, 2);
  }
  if (blocks.length > 0) return JSON.stringify(blocks, null, 2);
  return JSON.stringify(result, null, 2);
}

export function safeJsonParse(value) {
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}
