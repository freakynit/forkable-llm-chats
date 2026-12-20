// Model discovery through the standard OpenAI-compatible GET /models route
// (via the official SDK). Providers that attach richer metadata (context
// limits, reasoning/tool capabilities) keep it; plain OpenAI listings still
// work with just an id.
import { makeClient } from './client.js';
import { withRetry } from './retry.js';

export async function discoverModels({ baseUrl, apiKey }) {
  const client = makeClient({ baseUrl, apiKey });
  const page = await withRetry(() => client.models.list());
  const raw = Array.isArray(page?.data) ? page.data : [];
  const models = raw
    .map((item) => normalizeModel(item))
    .filter((model) => typeof model.id === 'string' && model.id !== '');
  models.sort((a, b) => a.id.localeCompare(b.id));
  return models;
}

function normalizeModel(item) {
  const capabilities = plainObject(item?.capabilities);
  const limits = plainObject(item?.limits);
  return {
    id: item.id,
    displayName: typeof item?.name === 'string' && item.name ? item.name : item.id,
    ownedBy: typeof item?.owned_by === 'string' ? item.owned_by : undefined,
    reasoningSupported:
      capabilities.reasoning?.supported === true ? true
        : capabilities.reasoning?.supported === false ? false
          : undefined,
    toolsSupported: capabilities.tools === true ? true : undefined,
    contextLength: positiveNumber(limits.context_length),
    maxOutputTokens: positiveNumber(limits.max_output_tokens),
  };
}

function plainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function positiveNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
}
