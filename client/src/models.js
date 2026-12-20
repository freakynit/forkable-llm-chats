// Model list assembly and per-model reasoning configuration. Discovery
// metadata (capabilities.reasoning.supported) is used when present; ids that
// look like reasoning models are handled by a fallback heuristic. Every value
// stays user-overridable from the Models settings tab.
const DEFAULT_LEVELS = ['low', 'medium', 'high'];
const REASONING_HINT =
  /(^|[\/_.-])(o[134](-mini|-pro)?|gpt-5|gpt-6|deepseek-r1|.*-r1|reason(er|ing)?|thinking|think|qwq|opus)/i;

export const LEVEL_CANDIDATES = ['minimal', 'low', 'medium', 'high'];

export function mergeModels(settings) {
  const discoveredIds = new Set(settings.models.discovered.map((model) => model.id));
  const custom = settings.models.custom.filter((model) => !discoveredIds.has(model.id));
  return [...settings.models.discovered, ...custom];
}

export function findModel(settings, modelId) {
  return mergeModels(settings).find((model) => model.id === modelId) ?? null;
}

// { supported, levels, defaultEffort } for a model, honoring user overrides.
export function reasoningFor(model, overrides) {
  const override = overrides?.[model.id];
  if (override) {
    return {
      supported: override.supported === true,
      levels: [...(override.levels ?? [])],
      defaultEffort: override.defaultEffort ?? null,
    };
  }
  const supported =
    model.reasoningSupported === true
      ? true
      : model.reasoningSupported === false
        ? false
        : REASONING_HINT.test(model.id);
  const levels = /gpt-5|gpt-6/i.test(model.id) ? ['minimal', ...DEFAULT_LEVELS] : [...DEFAULT_LEVELS];
  return { supported, levels, defaultEffort: supported ? 'medium' : null };
}

// The effort actually sent with the next request; null means "omit the
// parameter entirely".
export function effectiveEffort(settings) {
  const model = findModel(settings, settings.llm.model);
  if (!model) return null;
  const { supported, levels } = reasoningFor(model, settings.models.overrides);
  if (!supported) return null;
  const effort = settings.llm.effort;
  if (!effort || effort === 'off') return null;
  return levels.includes(effort) ? effort : null;
}

// MCP servers available to a chat: enabled globally (Settings) and not
// disabled for that specific conversation.
export function chatMcpServers(settings, mcpDisabledIds) {
  const disabled = new Set(mcpDisabledIds ?? []);
  return settings.mcp.servers.filter(
    (server) => server.enabled !== false && !disabled.has(server.id),
  );
}
