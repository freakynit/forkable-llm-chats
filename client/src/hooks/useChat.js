// Streaming chat engine: turns SSE events into conversation-tree updates.
// Deltas are buffered and flushed on a short interval so long responses do
// not re-render on every token.
import { useCallback, useMemo, useRef, useState } from 'react';

import { streamChat } from '../api/client.js';
import { effectiveEffort, chatMcpServers } from '../models.js';
import { composeSystemPrompt } from '../systemPrompt.js';
import { patchNode, upsertNode } from '../state/mutations.js';
import { createNode, flattenMessages, visiblePath } from '../state/tree.js';

const FLUSH_MS = 60;

function handleStreamEvent(event, buffer, flushBuffer, patchReply) {
  switch (event.type) {
    case 'reasoning':
      buffer.reasoning += event.text;
      break;
    case 'content':
      buffer.content += event.text;
      break;
    case 'tool_calls':
      patchReply((node) => ({
        toolCalls: [
          ...(node.toolCalls ?? []),
          ...event.calls.map((call) => ({
            id: call.id,
            name: call.name,
            argsJson: call.argsJson,
            result: null,
          })),
        ],
      }));
      break;
    case 'tool_result':
      patchReply((node) => ({
        toolCalls: (node.toolCalls ?? []).map((call) =>
          call.id === event.callId
            ? {
                ...call,
                result: {
                  isError: event.isError,
                  text: event.text,
                  durationMs: event.durationMs,
                },
              }
            : call,
        ),
      }));
      break;
    case 'iteration':
      // Stash the completed tool segment for history replay and stream the
      // next segment into the same reply card.
      flushBuffer();
      patchReply((node) => ({
        segments: [
          ...(node.segments ?? []),
          {
            content: node.content ?? '',
            reasoning: node.reasoning ?? '',
            toolCalls: node.toolCalls ?? [],
          },
        ],
        content: '',
        reasoning: '',
        toolCalls: [],
      }));
      break;
    case 'notice':
      patchReply((node) => ({
        notices: [...(node.notices ?? []), { level: event.level, text: event.text }],
      }));
      break;
    case 'error':
      flushBuffer();
      patchReply(() => ({ error: event.message }));
      break;
    default:
      break;
  }
}

export function useChat({ conversations, setConversations, settings, activeConvId, toast }) {
  const [streams, setStreams] = useState([]);
  const [composerText, setComposerText] = useState('');
  // Set while an existing user message is being rewritten: the composer
  // pre-fills with its text, and the next send re-parents it as a new
  // branch. A null value means "append at the active leaf".
  const [editing, setEditing] = useState(null);

  const conversationsRef = useRef(conversations);
  const settingsRef = useRef(settings);
  const activeIdRef = useRef(activeConvId);
  const streamsRef = useRef(new Map());

  conversationsRef.current = conversations;
  settingsRef.current = settings;
  activeIdRef.current = activeConvId;

  const activeConversation = () =>
    conversationsRef.current.find((conv) => conv.id === activeIdRef.current) ?? null;

  const streamingNodeIds = useMemo(
    () => new Set(streams.filter((stream) => stream.convId === activeConvId).map((stream) => stream.nodeId)),
    [streams, activeConvId],
  );

  const runStream = useCallback(
    async (convId, nodeId, payload) => {
      const controller = new AbortController();
      const buffer = { content: '', reasoning: '' };
      const patchReply = (patch) => setConversations((prev) => patchNode(prev, convId, nodeId, patch));
      const flushBuffer = () => {
        const { content, reasoning } = buffer;
        if (!content && !reasoning) return;
        buffer.content = '';
        buffer.reasoning = '';
        patchReply((node) => ({
          ...(content ? { content: (node.content ?? '') + content } : {}),
          ...(reasoning ? { reasoning: (node.reasoning ?? '') + reasoning } : {}),
        }));
      };
      const timer = setInterval(flushBuffer, FLUSH_MS);
      const streams = streamsRef.current;
      streams.set(nodeId, { convId, controller });
      setStreams((prev) => [...prev, { convId, nodeId }]);

      try {
        await streamChat(payload, {
          signal: controller.signal,
          onEvent: (event) => {
            if (!controller.signal.aborted) handleStreamEvent(event, buffer, flushBuffer, patchReply);
          },
        });
      } catch (err) {
        if (!controller.signal.aborted) {
          patchReply(() => ({ error: err.message }));
        }
      } finally {
        clearInterval(timer);
        flushBuffer();
        streams.delete(nodeId);
        setStreams((prev) => prev.filter((stream) => stream.nodeId !== nodeId));
      }
    },
    [setConversations],
  );

  const buildPayload = useCallback((convId, pathNodes, mcpDisabledIds) => {
    const settings = settingsRef.current;
    const llm = settings.llm;
    // A branch from a live reply uses the text available at send time and
    // tool calls whose results have already arrived.
    const history = pathNodes.map((node) => {
      if (!streamsRef.current.has(node.id)) return node;
      return { ...node, toolCalls: (node.toolCalls ?? []).filter((call) => call.result != null) };
    });
    return {
      // Stable per-conversation id — used as x-opencode-session for providers
      // that route per conversation (OpenCode Go).
      sessionId: convId,
      llm: {
        baseUrl: llm.baseUrl,
        apiKey: llm.apiKey,
        model: llm.model,
        reasoningEffort: effectiveEffort(settings),
      },
      systemPrompt: composeSystemPrompt(llm.systemPrompt),
      messages: flattenMessages(history),
      mcpServers: chatMcpServers(settings, mcpDisabledIds).map(stripServerFlags),
    };
  }, []);

  const send = useCallback(async () => {
    const conv = activeConversation();
    if (!conv) return;
    const text = composerText.trim();
    if (!text) return;

    const settings = settingsRef.current;
    if (!settings.llm.baseUrl || !settings.llm.model) {
      toast('Configure a provider and model in Settings first.', 'error');
      return null;
    }

    // The composer lives on the active-leaf card; sending from it appends a
    // child there (a sibling branch when the card already has children).
    const parentId = conv.activeLeafId;
    const userNode = createNode({ role: 'user', content: text, parentId });
    const assistantNode = createNode({
      role: 'assistant',
      parentId: userNode.id,
      model: settings.llm.model,
    });

    setConversations((prev) => {
      const current = prev.find((item) => item.id === conv.id);
      const wasEmpty = current && Object.keys(current.nodes).length === 0;
      let next = upsertNode(prev, conv.id, userNode, { setActive: false });
      next = upsertNode(next, conv.id, assistantNode, { setActive: true });
      if (wasEmpty) {
        next = next.map((item) =>
          item.id === conv.id
            ? { ...item, title: text.slice(0, 60) || 'New chat' }
            : item,
        );
      }
      return next;
    });
    setComposerText('');
    setEditing(null);

    const pathNodes = [...visiblePath(conv.nodes, parentId), userNode];
    const payload = buildPayload(conv.id, pathNodes, conv.mcpDisabledIds ?? []);
    await runStream(conv.id, assistantNode.id, payload);
    return true;
  }, [buildPayload, composerText, runStream, setConversations, toast]);

  const regenerate = useCallback(
    async (nodeId) => {
      const conv = activeConversation();
      if (!conv) return;
      const node = conv.nodes[nodeId];
      if (!node || node.role !== 'assistant' || streamsRef.current.has(nodeId)) return;

      const settings = settingsRef.current;
      if (!settings.llm.baseUrl || !settings.llm.model) {
        toast('Configure a provider and model in Settings first.', 'error');
        return;
      }

      const fresh = createNode({
        role: 'assistant',
        parentId: node.parentId,
        model: settings.llm.model,
      });
      setEditing(null);
      setConversations((prev) => upsertNode(prev, conv.id, fresh, { setActive: true }));

      const pathNodes = visiblePath(conv.nodes, node.parentId);
      const payload = buildPayload(conv.id, pathNodes, conv.mcpDisabledIds ?? []);
      await runStream(conv.id, fresh.id, payload);
    },
    [buildPayload, runStream, setConversations, toast],
  );

  // Rewriting a user message: the caller re-parents the composer (App moves
  // the active leaf to the message's parent — or the conversation start for
  // a first message); we just pre-fill the text and remember the source.
  const editMessage = useCallback((nodeId) => {
    const conv = activeConversation();
    const node = conv?.nodes[nodeId];
    if (!node || node.role !== 'user') return;
    setEditing({ editedId: nodeId });
    setComposerText(node.content ?? '');
  }, []);

  const clearEditing = useCallback(() => {
    setEditing(null);
  }, []);

  const stop = useCallback((nodeId) => {
    streamsRef.current.get(nodeId)?.controller.abort();
  }, []);

  const stopConversation = useCallback((convId) => {
    for (const stream of streamsRef.current.values()) {
      if (stream.convId === convId) stream.controller.abort();
    }
  }, []);

  const hasActiveReply = useCallback((nodeIds) => {
    return nodeIds.some((nodeId) => streamsRef.current.has(nodeId));
  }, []);

  return {
    streamingNodeIds,
    composerText,
    setComposerText,
    editing,
    send,
    stop,
    stopConversation,
    hasActiveReply,
    regenerate,
    editMessage,
    clearEditing,
  };
}

// localStorage-only flags never travel to the server.
function stripServerFlags(server) {
  const { enabled, ...rest } = server ?? {};
  return rest;
}
