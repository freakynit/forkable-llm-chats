import { createConversations } from '../api/client.js';

const LEGACY_KEY = 'forkable-chats/conversations/v1';

export async function migrateLegacyConversations(signal) {
  let legacy;
  try {
    legacy = JSON.parse(localStorage.getItem(LEGACY_KEY) ?? 'null');
  } catch (err) {
    return `Unable to read browser conversations: ${err.message}`;
  }
  if (legacy === null) return;
  if (!Array.isArray(legacy.conversations)) {
    return 'Unable to read the browser conversation list.';
  }
  if (legacy.conversations.length > 0) {
    await createConversations(legacy.conversations, signal);
  }

  // Keep the source intact until SQLite has acknowledged the migration.
  try {
    localStorage.removeItem(LEGACY_KEY);
  } catch (err) {
    return `Unable to clear migrated browser conversations: ${err.message}`;
  }
}
