import { useMemo, useState } from 'react';

import { searchConversations } from '../search.js';
import {
  IconBranch,
  IconClose,
  IconExport,
  IconImport,
  IconMessage,
  IconPlus,
  IconSearch,
  IconSettings,
  IconTrash,
} from './Icons.jsx';

export function Sidebar({
  conversations,
  ready = true,
  loadError,
  onRetryLoad,
  activeConversation,
  onSelect,
  onNew,
  onDelete,
  onOpenSearchResult,
  onImport,
  onExport,
  onOpenSettings,
  onClose,
}) {
  const [armedId, setArmedId] = useState(null);
  const [query, setQuery] = useState('');

  const results = useMemo(() => searchConversations(conversations, query), [conversations, query]);
  const searching = query.trim() !== '';

  const deleteConversation = (id) => {
    if (armedId === id) {
      onDelete(id);
      setArmedId(null);
    } else {
      setArmedId(id);
      setTimeout(() => setArmedId((current) => (current === id ? null : current)), 2500);
    }
  };

  const ordered = [...conversations].sort((a, b) => b.updatedAt - a.updatedAt);

  return (
    <aside className="sidebar" id="chat-sidebar" aria-label="Chat navigation">
      <div className="sidebar-brand">
        <span className="brand-mark">
          <IconBranch size={20} />
        </span>
        <span className="brand-name">Forkable Chats</span>
        <button type="button" className="icon-btn sidebar-close" aria-label="Close sidebar" onClick={onClose}>
          <IconClose size={18} />
        </button>
      </div>

      <button type="button" className="btn btn-primary sidebar-new" disabled={!ready} onClick={onNew}>
        <IconPlus size={15} /> New chat
      </button>

      <div className="sidebar-search">
        <IconSearch size={14} />
        <input
          type="text"
          aria-label="Search all chats"
          placeholder="Search all chats…"
          disabled={!ready}
          value={query}
          spellCheck={false}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setQuery('');
          }}
        />
        {searching && (
          <button
            type="button"
            className="icon-btn"
            title="Clear search"
            onClick={() => setQuery('')}
          >
            <IconClose size={13} />
          </button>
        )}
      </div>

      <h2 className="sidebar-section-title">{searching ? 'Search results' : 'Conversations'}</h2>
      <div className="conversation-list">
        {!ready ? (
          <div className="sidebar-empty" role="status">
            {loadError ? (
              <>
                <p>Unable to load chats. {loadError}</p>
                <button type="button" className="btn btn-small" onClick={onRetryLoad}>Retry</button>
              </>
            ) : 'Loading chats…'}
          </div>
        ) : searching ? (
          <>
            {results.length === 0 && (
              <p className="sidebar-empty">No matches for “{query.trim()}”.</p>
            )}
            {results.map((result) => (
              <button
                key={`${result.convId}:${result.nodeId ?? 'title'}`}
                type="button"
                className="search-result"
                onClick={() => onOpenSearchResult(result.convId, result.nodeId)}
              >
                <span className="search-result-chat">
                  {result.kind === 'title' && <span className="tag tag-accent">Title</span>}
                  <span className="conversation-title">{result.convTitle}</span>
                </span>
                <span className="search-result-snippet">
                  {result.snippet.before}
                  <mark>{result.snippet.match}</mark>
                  {result.snippet.after}
                </span>
              </button>
            ))}
          </>
        ) : (
          <>
            {ordered.length === 0 && (
              <p className="sidebar-empty">No conversations yet.</p>
            )}
            {ordered.map((conv) => (
              <div
                key={conv.id}
                className={`conversation-item ${conv.id === activeConversation?.id ? 'active' : ''}`}
              >
                <button
                  type="button"
                  className="conversation-open"
                  aria-current={conv.id === activeConversation?.id ? 'true' : undefined}
                  onClick={() => onSelect(conv.id)}
                >
                  <IconMessage size={15} />
                  <span className="conversation-title" title={conv.title || 'New chat'}>
                    {conv.title || 'New chat'}
                  </span>
                </button>
                <button
                  type="button"
                  className={`icon-btn ${armedId === conv.id ? 'armed' : ''}`}
                  title={armedId === conv.id ? 'Click again to delete' : 'Delete conversation'}
                  onClick={() => deleteConversation(conv.id)}
                >
                  {armedId === conv.id ? <span className="arm-text">Sure?</span> : <IconTrash size={14} />}
                </button>
              </div>
            ))}
          </>
        )}
      </div>

      <div className="sidebar-foot">
        <div className="sidebar-io">
          <button type="button" className="btn btn-ghost" disabled={!ready} onClick={onImport}>
            <IconImport size={14} /> Import
          </button>
          <button type="button" className="btn btn-ghost" disabled={!ready} onClick={onExport}>
            <IconExport size={14} /> Export
          </button>
        </div>
        <button type="button" className="btn btn-ghost sidebar-settings" onClick={onOpenSettings}>
          <IconSettings size={15} /> Settings
        </button>
      </div>
    </aside>
  );
}
