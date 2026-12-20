// Chat orchestration: prepares MCP tools, then runs the agent loop (stream a
// turn, execute requested tools, feed results back) until the model answers
// without tool calls. Everything the client needs to render the run live is
// forwarded as SSE events.
import { makeClient, sessionHeadersFor } from '../llm/client.js';
import { streamAssistantTurn } from '../llm/chatStream.js';
import { isRetryableError } from '../llm/retry.js';
import { safeJsonParse, toOpenAiToolDefinition, toolResultText } from '../mcp/tools.js';
import { createSseWriter } from '../sse.js';

export function createChatHandler({ config, mcpRegistry }) {
  return (req, res, body) => {
    const base = createSseWriter(res);
    const timer = setInterval(() => base.ping(), 15_000);
    const sse = {
      send: base.send,
      close() {
        clearInterval(timer);
        base.close();
      },
    };
    const abort = new AbortController();
    // res 'close' fires when the client disconnects (or after normal end,
    // where the abort is harmless because the stream already finished).
    res.on('close', () => abort.abort());

    runChat({ body, config, mcpRegistry, sse, signal: abort.signal })
      .catch((error) => {
        if (!abort.signal.aborted) {
          sse.send({ type: 'error', message: describe(error) });
        }
      })
      .finally(() => sse.close());
  };
}

async function runChat({ body, config, mcpRegistry, sse, signal }) {
  const client = makeClient({ baseUrl: body.llm.baseUrl, apiKey: body.llm.apiKey });
  // Per-conversation headers (x-opencode-session on opencode.ai hosts).
  const headers = sessionHeadersFor(body.llm.baseUrl, body.sessionId);

  let tools = [];
  if (body.mcpServers.length > 0) {
    const { statuses, tools: mcpTools } = await mcpRegistry.ensureServers(body.mcpServers);
    for (const status of statuses) {
      sse.send({
        type: 'status',
        serverId: status.serverId,
        ok: status.ok,
        toolCount: status.ok ? status.toolCount : undefined,
        error: status.ok ? undefined : status.error,
      });
      if (!status.ok) {
        sse.send({
          type: 'notice',
          level: 'warn',
          text: `MCP server "${status.serverId}" unavailable: ${status.error}`,
        });
      }
    }
    tools = mcpTools;
  }

  const messages = [];
  if (body.systemPrompt) {
    messages.push({ role: 'system', content: body.systemPrompt });
  }
  messages.push(...body.messages);

  const providerTools = tools.map(toOpenAiToolDefinition);
  const toolsByName = new Map(tools.map((tool) => [tool.definition.name, tool]));

  let iteration = 0;
  let forceFinal = false;

  while (true) {
    if (iteration > 0) {
      sse.send({ type: 'iteration', index: iteration });
    }

    // Retrying is only safe before the first delta reaches the client; after
    // that a duplicate stream would garble the transcript.
    let emitted = false;
    const onEvent = (event) => {
      emitted = true;
      sse.send(event);
    };

    let turn;
    let attempt = 0;
    while (true) {
      try {
        turn = await streamAssistantTurn({
          client,
          llm: body.llm,
          messages,
          tools: forceFinal ? [] : providerTools,
          headers,
          signal,
          onEvent,
        });
        break;
      } catch (error) {
        attempt += 1;
        const reason = describe(error);
        if (emitted || signal.aborted || attempt >= config.chat.maxStreamRetries || !isRetryableError(error)) {
          throw new Error(reason);
        }
        await sleep(600 * 2 ** (attempt - 1));
      }
    }

    if (turn.toolCalls.length === 0) {
      sse.send({ type: 'done' });
      return;
    }

    const announcedCalls = turn.toolCalls.map(({ id, name, argsJson }) => ({ id, name, argsJson }));
    sse.send({ type: 'tool_calls', calls: announcedCalls });
    messages.push({
      role: 'assistant',
      content: turn.content || null,
      tool_calls: turn.toolCalls.map(({ id, name, argsJson }) => ({
        id,
        type: 'function',
        function: { name, arguments: argsJson },
      })),
    });

    if (iteration + 1 >= config.chat.maxToolLoops) {
      forceFinal = true;
    }

    for (const call of turn.toolCalls) {
      if (signal.aborted) throw new Error('Request aborted.');
      const startedAt = Date.now();
      let isError = false;
      let text;
      const tool = toolsByName.get(call.name);
      if (!tool) {
        isError = true;
        text = `Unknown or disabled tool: ${call.name}`;
      } else {
        try {
          const result = await mcpRegistry.callTool(tool, safeJsonParse(call.argsJson) ?? {}, { signal });
          isError = result?.isError === true;
          text = toolResultText(result) || '(empty tool result)';
        } catch (err) {
          isError = true;
          text = describe(err);
        }
      }
      signal.throwIfAborted();
      messages.push({ role: 'tool', tool_call_id: call.id, content: text });
      sse.send({
        type: 'tool_result',
        callId: call.id,
        name: call.name,
        isError,
        text,
        durationMs: Date.now() - startedAt,
      });
    }
    iteration += 1;
  }
}

function describe(error) {
  if (error?.status && error.status >= 400 && error.status < 600) {
    return `Provider error ${error.status}: ${error.error?.message || error.message}`;
  }
  return error?.message || String(error);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
