// Small UI preferences (localStorage), separate from settings/ and
// conversations/ so import-export features can remember choices without
// touching provider config. Keep this shape flat: string → boolean/number.
const KEY = 'forkable-chats/prefs/v1';

const DEFAULTS = {
  // Last choice in the export dialog for including tool calls and results.
  exportIncludeToolCalls: true,
};

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function loadPrefs() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return structuredClone(DEFAULTS);
    const parsed = JSON.parse(raw);
    return isPlainObject(parsed) ? { ...DEFAULTS, ...parsed } : structuredClone(DEFAULTS);
  } catch (err) {
    console.warn('Ignoring unreadable prefs storage:', err.message);
    return structuredClone(DEFAULTS);
  }
}

export function savePrefs(prefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
    return null;
  } catch (err) {
    return `Unable to save preferences: ${err.message}`;
  }
}
