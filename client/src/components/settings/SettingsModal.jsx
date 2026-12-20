import { useState } from 'react';

import { Modal } from '../Modal.jsx';
import { AppearanceTab } from './AppearanceTab.jsx';
import { McpTab } from './McpTab.jsx';
import { ModelsTab } from './ModelsTab.jsx';

const TABS = [
  { id: 'models', label: 'Models' },
  { id: 'mcp', label: 'MCP Servers' },
  { id: 'appearance', label: 'Appearance' },
];

export function SettingsModal({ settings, setSettings, toast, onClose }) {
  const [tab, setTab] = useState('models');

  return (
    <Modal title="Settings" onClose={onClose} wide>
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
      {tab === 'models' && (
        <ModelsTab settings={settings} setSettings={setSettings} toast={toast} />
      )}
      {tab === 'mcp' && <McpTab settings={settings} setSettings={setSettings} toast={toast} />}
      {tab === 'appearance' && <AppearanceTab settings={settings} setSettings={setSettings} />}
    </Modal>
  );
}
