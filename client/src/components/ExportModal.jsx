// Export dialog, two flavors:
//   - "JSON" — multi-select chats, optional tool calls, one download file
//     (the importable backup; the tool-calls choice is remembered via
//     storage/prefs.js).
//   - "Browseable HTML" — one chat as a standalone index.html or a ZIP
//     with index.html and data.json (htmlExport.js).
import { useState } from 'react';

import { buildExportPayload, downloadJson } from '../transfer.js';
import { exportConversationHtml } from '../htmlExport.js';
import { loadPrefs, savePrefs } from '../storage/prefs.js';
import { Modal } from './Modal.jsx';

const TABS = [
  { id: 'json', label: 'JSON backup' },
  { id: 'html', label: 'Browseable HTML' },
];

export function ExportModal({ conversations, activeId, toast, onClose }) {
  const ordered = [...conversations].sort((a, b) => b.updatedAt - a.updatedAt);
  const [tab, setTab] = useState('json');

  return (
    <Modal title="Export chats" onClose={onClose} wide>
      <nav className="settings-tabs">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`settings-tab ${tab === item.id ? 'active' : ''}`}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </nav>
      {tab === 'json' ? (
        <JsonExport
          ordered={ordered}
          toast={toast}
          onClose={onClose}
        />
      ) : (
        <HtmlExport
          ordered={ordered}
          activeId={activeId}
          toast={toast}
          onClose={onClose}
        />
      )}
    </Modal>
  );
}

function JsonExport({ ordered, toast, onClose }) {
  const [selected, setSelected] = useState(() => new Set(ordered.map((conv) => conv.id)));
  const [includeToolCalls, setIncludeToolCalls] = useState(() => loadPrefs().exportIncludeToolCalls);

  const allSelected = ordered.length > 0 && selected.size === ordered.length;

  const toggle = (id) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const toggleAll = () =>
    setSelected(allSelected ? new Set() : new Set(ordered.map((conv) => conv.id)));

  const toggleToolCalls = () =>
    setIncludeToolCalls((prev) => {
      const next = !prev;
      const error = savePrefs({ exportIncludeToolCalls: next });
      if (error) toast(error, 'error');
      return next;
    });

  const run = () => {
    if (selected.size === 0) return;
    const payload = buildExportPayload(ordered, [...selected], includeToolCalls);
    const date = new Date().toISOString().slice(0, 10);
    downloadJson(`forkable-chats-${date}.json`, payload);
    toast(
      `Exported ${selected.length} chat${selected.length === 1 ? '' : 's'} ${
        includeToolCalls ? 'with' : 'without'
      } tool calls.`,
    );
    onClose();
  };

  return (
    <div className="settings-body">
      <section className="settings-section">
        <h3>Chats to export</h3>
        {ordered.length === 0 ? (
          <p className="empty-note">No chats to export yet.</p>
        ) : (
          <>
            <label className="pick-row pick-row-head">
              <input
                type="checkbox"
                checked={allSelected}
                onChange={toggleAll}
              />
              <span className="pick-row-title">{allSelected ? 'Deselect all' : 'Select all'}</span>
              <span className="tag tag-muted">
                {selected.length}/{ordered.length}
              </span>
            </label>
            <div className="pick-list">
              {ordered.map((conv) => (
                <label key={conv.id} className="pick-row">
                  <input
                    type="checkbox"
                    checked={selected.has(conv.id)}
                    onChange={() => toggle(conv.id)}
                  />
                  <span className="pick-row-title">{conv.title || 'New chat'}</span>
                  <span className="tag tag-muted">
                    {Object.keys(conv.nodes).length} cards
                  </span>
                </label>
              ))}
            </div>
          </>
        )}
      </section>

      <section className="settings-section">
        <h3>File contents</h3>
        <label className="pick-row">
          <input
            type="checkbox"
            checked={includeToolCalls}
            onChange={toggleToolCalls}
          />
          <span className="pick-row-title">Include tool calls and results</span>
        </label>
        <p className="field-hint">
          When off, the trees keep every message but drop the tool runs (call arguments and
          results) that produced them. Imports accept both kinds of file.
        </p>
        <div className="confirm-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={selected.size === 0}
            onClick={run}
          >
            Export {selected.length} chat{selected.length === 1 ? '' : 's'}
          </button>
        </div>
      </section>
    </div>
  );
}

function HtmlExport({ ordered, activeId, toast, onClose }) {
  // Single-select: the active chat starts pre-picked (first chat otherwise).
  const [pick, setPick] = useState(() =>
    ordered.some((conv) => conv.id === activeId)
      ? activeId
      : (ordered[0]?.id ?? null),
  );
  const [split, setSplit] = useState(false);
  const [busy, setBusy] = useState(false);

  const run = async () => {
    const conv = ordered.find((item) => item.id === pick);
    if (!conv || busy) return;
    setBusy(true);
    try {
      await exportConversationHtml(conv, { split });
      toast(`Exported "${conv.title || 'New chat'}" as ${split ? 'a ZIP with HTML and JSON' : 'a standalone index.html'}.`);
      onClose();
    } catch (err) {
      console.error('HTML export failed:', err);
      toast(`HTML export failed: ${err?.message ?? 'unknown error'}`, 'error');
      setBusy(false);
    }
  };

  return (
    <div className="settings-body">
      <section className="settings-section">
        <h3>Chat to export</h3>
        {ordered.length === 0 ? (
          <p className="empty-note">No chats to export yet.</p>
        ) : (
          <div className="pick-list">
            {ordered.map((conv) => (
              <label key={conv.id} className="pick-row">
                <input
                  type="radio"
                  name="html-export-chat"
                  checked={pick === conv.id}
                  disabled={busy}
                  onChange={() => setPick(conv.id)}
                />
                <span className="pick-row-title">{conv.title || 'New chat'}</span>
                <span className="tag tag-muted">
                  {Object.keys(conv.nodes).length} cards
                </span>
              </label>
            ))}
          </div>
        )}
      </section>

      <section className="settings-section" aria-labelledby="html-export-format">
        <h3 id="html-export-format">File format</h3>
        <div className="pick-list" role="radiogroup" aria-labelledby="html-export-format">
          <label className="pick-row">
            <input
              type="radio"
              name="html-export-format"
              checked={!split}
              disabled={busy}
              onChange={() => setSplit(false)}
            />
            <span className="pick-row-title">Single HTML file</span>
          </label>
          <label className="pick-row">
            <input
              type="radio"
              name="html-export-format"
              checked={split}
              disabled={busy}
              onChange={() => setSplit(true)}
            />
            <span className="pick-row-title">Separate HTML and JSON files (ZIP)</span>
          </label>
        </div>
        <p className="field-hint">
          {split ? (
            <>Unzip <code>index.html</code> and <code>data.json</code> into the same folder.
              The viewer loads the JSON automatically on a web server. When you open the HTML
              directly from disk, select <code>data.json</code> in the viewer.</>
          ) : (
            <>Open <code>index.html</code> directly in a browser. It contains the viewer and
              the conversation and works offline.</>
          )}
        </p>
        <p className="field-hint">
          Both formats include the message text and all branches. Use JSON backup to include tool runs.
        </p>
        <div className="confirm-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!pick || busy}
            onClick={run}
          >
            {busy ? 'Rendering…' : split ? 'Export ZIP' : 'Export index.html'}
          </button>
        </div>
      </section>
    </div>
  );
}
