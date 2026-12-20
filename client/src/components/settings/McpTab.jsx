import { useState } from 'react';

import { listMcpTools } from '../../api/client.js';
import { parseMcpServers, serializeMcpServers } from '../../mcp.js';
import { IconTool } from '../Icons.jsx';

const EMPTY_BLOCK = JSON.stringify({ mcpServers: {} }, null, 2);

export function McpTab({ settings, setSettings, toast }) {
  const servers = settings.mcp.servers;
  const [text, setText] = useState(() =>
    servers.length > 0 ? serializeMcpServers(servers) : EMPTY_BLOCK,
  );
  const [error, setError] = useState(null);
  const [testingId, setTestingId] = useState(null);
  const [testResults, setTestResults] = useState({}); // serverId -> { ok, text }

  const apply = () => {
    try {
      const next = parseMcpServers(text);
      setSettings((prev) => ({ ...prev, mcp: { ...prev.mcp, servers: next } }));
      setText(serializeMcpServers(next)); // canonical view of what was saved
      setError(null);
      toast(`Saved ${next.length} MCP server${next.length === 1 ? '' : 's'}.`);
    } catch (err) {
      setError(err.message);
      toast(err.message, 'error');
    }
  };

  const resetBlock = () => {
    setText(servers.length > 0 ? serializeMcpServers(servers) : EMPTY_BLOCK);
    setError(null);
  };

  const test = async (server) => {
    setTestingId(server.id);
    try {
      const { servers: results } = await listMcpTools([{ ...server, enabled: true }]);
      const result = results[0];
      setTestResults((prev) => ({
        ...prev,
        [server.id]: result.ok
          ? {
              ok: true,
              text: `${result.tools.length} tool${result.tools.length === 1 ? '' : 's'}: ${result.tools.map((tool) => tool.name).join(', ')}`,
            }
          : { ok: false, text: result.error },
      }));
    } catch (err) {
      setTestResults((prev) => ({ ...prev, [server.id]: { ok: false, text: err.message } }));
    } finally {
      setTestingId(null);
    }
  };

  return (
    <div className="settings-body">
      <section className="settings-section">
        <h3>MCP servers</h3>
        <p className="section-note">
          One JSON block, the same shape as Claude Desktop and nano-rag configs.
          stdio servers run local processes with{' '}
          <code>command</code> + <code>args</code> + <code>env</code>; remote servers
          use <code>url</code> + <code>headers</code> + <code>transport</code> (<code>auto</code>,{' '}
          <code>streamable-http</code>, or <code>sse</code>). Set{' '}
          <code>&quot;enabled&quot;: false</code> to keep a server without sending it to the
          model. The block lives in this browser; the backend connects on demand while chatting.
          Per-chat toggles live in the composer&apos;s MCP picker.
        </p>
        <textarea
          className="mcp-json"
          spellCheck={false}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        {error && <p className="mcp-json-error">{error}</p>}
        <div className="field-row">
          <button type="button" className="btn btn-primary" onClick={apply}>Apply</button>
          <button type="button" className="btn btn-ghost" onClick={resetBlock}>Reset</button>
        </div>
      </section>

      <section className="settings-section">
        <h3>Saved servers</h3>
        <p className="section-note">Connected on demand while chatting; test one here.</p>
        {servers.length === 0 && <p className="empty-note">No MCP servers saved yet.</p>}
        {servers.map((server) => (
          <div key={server.id} className={`mcp-card ${server.enabled === false ? 'mcp-disabled' : ''}`}>
            <div className="mcp-head">
              <IconTool size={14} />
              <span className="mcp-id">{server.id}</span>
              <span className="tag tag-muted">{server.type === 'stdio' ? 'stdio' : server.transport}</span>
              {server.enabled === false && <span className="tag">disabled</span>}
              <button
                type="button"
                className="btn btn-ghost btn-small mcp-test"
                onClick={() => test(server)}
                disabled={testingId === server.id}
              >
                {testingId === server.id ? 'Testing…' : 'Test'}
              </button>
            </div>
            <div className="mcp-detail">
              {server.type === 'stdio'
                ? `${server.command} ${(server.args ?? []).join(' ')}`
                : server.url}
            </div>
            {testResults[server.id] && (
              <div className={`mcp-result ${testResults[server.id].ok ? 'mcp-ok' : 'mcp-fail'}`}>
                {testResults[server.id].text}
              </div>
            )}
          </div>
        ))}
      </section>
    </div>
  );
}
