import { useCallback, useEffect, useRef, useState } from 'react';

import {
  createConversations,
  fetchConversations,
  removeConversation,
  saveConversations,
} from '../api/client.js';
import { migrateLegacyConversations } from '../storage/conversations.js';

const SAVE_INTERVAL_MS = 300;
const RETRY_DELAY_MS = 3000;
const SAVE_TIMEOUT_MS = 30_000;

export function useConversations(toast) {
  const [conversations, setConversations] = useState([]);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const latest = useRef(conversations);
  // Immutable tree mutations replace only the affected conversation objects.
  const persisted = useRef(new Map());

  useEffect(() => {
    latest.current = conversations;
  }, [conversations]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    const load = async () => {
      try {
        const migrationWarning = await migrateLegacyConversations(signal);
        const saved = await fetchConversations(signal);
        if (signal.aborted) return;
        persisted.current = new Map(saved.map((conversation) => [conversation.id, conversation]));
        setConversations(saved);
        setReady(true);
        if (migrationWarning) toast(migrationWarning, 'error');
      } catch (err) {
        if (!signal.aborted) setLoadError(err.message);
      }
    };

    load();
    return () => controller.abort();
  }, [loadAttempt, toast]);

  const retryLoad = useCallback(() => {
    setLoadError(null);
    setLoadAttempt((attempt) => attempt + 1);
  }, []);

  const add = useCallback(async (added) => {
    await createConversations(added);
    for (const conversation of added) persisted.current.set(conversation.id, conversation);
    setConversations((current) => [...added, ...current]);
  }, []);

  const remove = useCallback(async (id) => {
    await removeConversation(id);
    persisted.current.delete(id);
    setConversations((current) => current.filter((conversation) => conversation.id !== id));
  }, []);

  useEffect(() => {
    if (!ready) return;
    let saving = false;
    let retryAt = 0;
    const pending = () => latest.current.filter((conversation) => {
      const saved = persisted.current.get(conversation.id);
      return saved && saved !== conversation;
    });

    const save = async () => {
      if (saving || performance.now() < retryAt) return;
      const changed = pending();
      if (changed.length === 0) return;
      saving = true;
      try {
        await saveConversations(changed, AbortSignal.timeout(SAVE_TIMEOUT_MS));
        for (const conversation of changed) {
          if (persisted.current.has(conversation.id)) {
            persisted.current.set(conversation.id, conversation);
          }
        }
        retryAt = 0;
      } catch (err) {
        if (retryAt === 0) toast(`Unable to save conversations: ${err.message}`, 'error');
        retryAt = performance.now() + RETRY_DELAY_MS;
      } finally {
        saving = false;
      }
    };

    const confirmLeave = (event) => {
      if (!pending().length) return;
      event.preventDefault();
      event.returnValue = true;
    };

    const timer = setInterval(save, SAVE_INTERVAL_MS);
    window.addEventListener('beforeunload', confirmLeave);
    return () => {
      clearInterval(timer);
      window.removeEventListener('beforeunload', confirmLeave);
    };
  }, [ready, toast]);

  return { conversations, setConversations, ready, loadError, retryLoad, add, remove };
}
