// Settings persistence (localStorage). Everything user-configurable lives
// here: provider credentials, model list + per-model reasoning settings,
// MCP servers, theme. The server never stores any of it.
const KEY = 'forkable-chats/settings/v1';

const DEFAULTS = {
  llm: {
    baseUrl: '',
    apiKey: '',
    model: '',
    effort: 'off',
    systemPrompt: '',
  },
  models: {
    discovered: [],
    custom: [],
    overrides: {},
  },
  mcp: {
    servers: [],
  },
  appearance: {
    theme: '', // '' follows the OS, otherwise 'dark' | 'light'
  },
};

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function merge(defaults, stored) {
  const merged = { ...defaults };
  for (const [key, value] of Object.entries(stored ?? {})) {
    if (isPlainObject(defaults[key]) && isPlainObject(value)) {
      merged[key] = merge(defaults[key], value);
    } else if (value !== undefined) {
      merged[key] = value;
    }
  }
  return merged;
}

export function loadSettings() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return structuredClone(DEFAULTS);
    return merge(DEFAULTS, JSON.parse(raw));
  } catch (err) {
    console.warn('Ignoring unreadable settings storage:', err.message);
    return structuredClone(DEFAULTS);
  }
}

export function saveSettings(settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
    return null;
  } catch (err) {
    return `Unable to save settings: ${err.message}`;
  }
}
