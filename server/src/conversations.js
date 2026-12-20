import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';

const databasePath = fileURLToPath(new URL('../../data/conversations.sqlite', import.meta.url));

export function openConversationStore() {
  mkdirSync(dirname(databasePath), { recursive: true });
  const db = new Database(databasePath);
  db.pragma('journal_mode = WAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY NOT NULL,
      updated_at INTEGER NOT NULL,
      snapshot TEXT NOT NULL
    );
  `);

  const list = db.prepare('SELECT snapshot FROM conversations ORDER BY updated_at DESC, rowid DESC');
  const insert = db.prepare(`
    INSERT INTO conversations (id, updated_at, snapshot)
    VALUES (?, ?, ?) ON CONFLICT(id) DO NOTHING
  `);
  const update = db.prepare(`
    UPDATE conversations SET updated_at = ?, snapshot = ? WHERE id = ?
  `);
  const remove = db.prepare('DELETE FROM conversations WHERE id = ?');

  return {
    list: () => list.all().map(({ snapshot }) => JSON.parse(snapshot)),
    add: db.transaction((conversations) => {
      for (const conversation of conversations) {
        insert.run(conversation.id, conversation.updatedAt, JSON.stringify(conversation));
      }
    }),
    // An in-flight autosave may arrive after a deletion. Only update existing rows.
    save: db.transaction((conversations) => {
      for (const conversation of conversations) {
        update.run(conversation.updatedAt, JSON.stringify(conversation), conversation.id);
      }
    }),
    remove: (id) => remove.run(id),
    close: () => db.close(),
  };
}
