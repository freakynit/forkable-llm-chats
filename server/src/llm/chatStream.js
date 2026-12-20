// Streams one assistant turn (a single chat.completions call) and reports
// deltas as they arrive. Tool-call fragments are reassembled by index, the
// way providers stream `delta.tool_calls` partial objects.
export async function streamAssistantTurn({ client, llm, messages, tools, headers, signal, onEvent }) {
  const params = {
    model: llm.model,
    messages,
    stream: true,
  };
  if (Array.isArray(tools) && tools.length > 0) {
    params.tools = tools;
  }
  if (llm.reasoningEffort) {
    params.reasoning_effort = llm.reasoningEffort;
  }

  const stream = await client.chat.completions.create(params, { headers, signal });

  let content = '';
  let reasoning = '';
  const toolCalls = new Map();

  for await (const chunk of stream) {
    const delta = chunk.choices?.[0]?.delta;
    if (!delta) continue;

    if (typeof delta.reasoning_content === 'string' && delta.reasoning_content) {
      reasoning += delta.reasoning_content;
      onEvent({ type: 'reasoning', text: delta.reasoning_content });
    }
    if (typeof delta.content === 'string' && delta.content) {
      content += delta.content;
      onEvent({ type: 'content', text: delta.content });
    }
    for (const part of delta.tool_calls ?? []) {
      const call = accumulateToolCall(toolCalls, part);
      if (call.id && call.name && !call.announced) {
        call.announced = true;
        onEvent({
          type: 'tool_call',
          index: call.index,
          id: call.id,
          name: call.name,
        });
      }
    }
  }

  return {
    content,
    reasoning,
    toolCalls: [...toolCalls.values()]
      .sort((a, b) => a.index - b.index)
      .map(({ index, id, name, argsJson }) => ({ index, id, name, argsJson })),
  };
}

function accumulateToolCall(toolCalls, part) {
  const index = part.index ?? 0;
  let call = toolCalls.get(index);
  if (!call) {
    call = { index, id: '', name: '', argsJson: '', announced: false };
    toolCalls.set(index, call);
  }
  if (part.id) call.id = part.id;
  if (part.function?.name) call.name = part.function.name;
  if (typeof part.function?.arguments === 'string') {
    call.argsJson += part.function.arguments;
  }
  return call;
}
