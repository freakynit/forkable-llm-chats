// Import dialog: choose a JSON export (this app's format or a raw
// conversations file), preview it, and save the selected chats as copies.
import { useRef, useState } from 'react';

import { parseImport } from '../transfer.js';
import { IconImport } from './Icons.jsx';
import { Modal } from './Modal.jsx';

export function ImportModal({ onClose, onImport }) {
  const fileRef = useRef(null);
  const [parsed, setParsed] = useState(null); // { conversations, includeToolCalls }
  const [selected, setSelected] = useState(() => new Set());
  const [error, setError] = useState(null);
  const [importing, setImporting] = useState(false);

  const pick = async (file) => {
    setError(null);
    setParsed(null);
    setSelected(new Set());
    try {
      const result = parseImport(await file.text());
      setParsed(result);
      setSelected(new Set(result.conversations.map((conv) => conv.id)));
    } catch (err) {
      setError(err.message);
    }
  };

  const choose = () => fileRef.current?.click();

  const toggle = (id) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const toggleAll = () => {
    if (!parsed) return;
    setSelected((prev) =>
      prev.size === parsed.conversations.length ? new Set() : new Set(parsed.conversations.map((c) => c.id)),
    );
  };

  const close = () => {
    if (!importing) onClose();
  };

  const run = async () => {
    if (!parsed || selected.size === 0 || importing) return;
    setError(null);
    setImporting(true);
    try {
      await onImport(parsed.conversations.filter((conv) => selected.has(conv.id)));
    } catch (err) {
      setError(`Unable to import chats: ${err.message}`);
    } finally {
      setImporting(false);
    }
  };

  return (
    <Modal title="Import chats" onClose={close} wide>
      <div className="settings-body" aria-busy={importing}>
        <section className="settings-section">
          <h3>From a JSON file</h3>
          <p className="section-note">
            Choose a Forkable Chats JSON export. Each selected chat is saved as a copy.
          </p>

          {!parsed && (
            <button type="button" className="btn" onClick={choose}>
              <IconImport size={14} /> Choose JSON file…
            </button>
          )}
          {error && (
            <>
              <p className="import-error" role="alert">{error}</p>
              <button type="button" className="btn" onClick={choose}>
                <IconImport size={14} /> Choose another file…
              </button>
            </>
          )}

          {parsed && (
            <>
              <label className="pick-row pick-row-head">
                <input
                  type="checkbox"
                  checked={selected.size === parsed.conversations.length}
                  disabled={importing}
                  onChange={toggleAll}
                />
                <span className="pick-row-title">
                  {selected.size === parsed.conversations.length ? 'Deselect all' : 'Select all'}
                </span>
                <span className="tag tag-muted">
                  {selected.size}/{parsed.conversations.length}
                </span>
              </label>
              <div className="pick-list">
                {parsed.conversations.map((conv) => (
                  <label key={conv.id} className="pick-row">
                    <input
                      type="checkbox"
                      checked={selected.has(conv.id)}
                      disabled={importing}
                      onChange={() => toggle(conv.id)}
                    />
                    <span className="pick-row-title">{conv.title || 'New chat'}</span>
                    <span className="tag tag-muted">
                      {Object.keys(conv.nodes).length} cards
                    </span>
                  </label>
                ))}
              </div>
              {parsed.includeToolCalls === false && (
                <p className="field-hint">
                  This export left tool calls and results out — those replies keep only their
                  message text.
                </p>
              )}
              <div className="confirm-actions">
                <button type="button" className="btn btn-ghost" disabled={importing} onClick={close}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={selected.size === 0 || importing}
                  onClick={run}
                >
                  {importing ? 'Importing…' : `Import ${selected.size} chat${selected.size === 1 ? '' : 's'}`}
                </button>
              </div>
            </>
          )}
        </section>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept=".json,application/json"
        className="import-file-input"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) pick(file);
          event.target.value = ''; // allow re-picking the same file
        }}
      />
    </Modal>
  );
}
