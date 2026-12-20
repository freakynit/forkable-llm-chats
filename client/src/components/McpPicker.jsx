// Per-chat MCP availability control, mounted in the composer. A small
// "MCP n/total" button opens a popover listing every configured server with
// a toggle; toggles only affect the active conversation. Servers disabled
// globally in Settings stay listed but locked ("off in Settings").
import { useEffect, useRef, useState } from 'react';

import { IconTool } from './Icons.jsx';

export function McpPicker({ servers, disabledIds, onToggle, onOpenSettings }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const configured = servers ?? [];
  const available = configured.filter(
    (server) => server.enabled !== false && !(disabledIds ?? []).includes(server.id),
  ).length;

  return (
    <div className="mcp-picker" ref={rootRef}>
      <button
        type="button"
        className={`btn btn-small btn-ghost mcp-picker-btn ${available > 0 ? 'has-active' : ''}`}
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="dialog"
        aria-expanded={open}
        title="MCP servers available to this chat"
      >
        <IconTool size={13} />
        {`MCP ${configured.length > 0 ? `${available}/${configured.length}` : ''}`}
      </button>
      {open && (
        <div className="mcp-popover" role="dialog">
          <div className="mcp-popover-title">MCP servers — this chat</div>
          <McpPickerMenu
            servers={servers}
            disabledIds={disabledIds}
            onToggle={onToggle}
            onOpenSettings={() => {
              onOpenSettings?.();
              setOpen(false);
            }}
          />
        </div>
      )}
    </div>
  );
}

// The popover body, exported separately so render checks can cover the rows
// without simulating a click.
export function McpPickerMenu({ servers, disabledIds, onToggle, onOpenSettings }) {
  if ((servers ?? []).length === 0) {
    return (
      <div className="mcp-empty">
        <p>No MCP servers configured.</p>
        <button type="button" className="btn btn-small" onClick={onOpenSettings}>
          Open Settings
        </button>
      </div>
    );
  }
  return (servers ?? []).map((server) => {
    const globallyOff = server.enabled === false;
    const chatOff = (disabledIds ?? []).includes(server.id);
    return (
      <label key={server.id} className={`mcp-row ${globallyOff ? 'mcp-row-off' : ''}`}>
        <input
          type="checkbox"
          checked={!globallyOff && !chatOff}
          disabled={globallyOff}
          onChange={() => onToggle?.(server.id)}
        />
        <span className="mcp-row-id">{server.id}</span>
        <span className="tag tag-muted">
          {server.type === 'stdio' ? 'stdio' : server.transport}
        </span>
        {globallyOff && <span className="mcp-row-note">off in Settings</span>}
      </label>
    );
  });
}
