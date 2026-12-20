import { IconBranch, IconMenu, IconMoon, IconSettings, IconSun } from './Icons.jsx';
import { Select } from './Select.jsx';

export function TopBar({
  title,
  models,
  modelValue,
  onModelChange,
  effortOptions,
  effortValue,
  onEffortChange,
  effortDisabled,
  onToggleTheme,
  onOpenSettings,
  sidebarOpen,
  onToggleSidebar,
  branchMapOpen,
  onToggleBranchMap,
}) {
  const modelOptions =
    models.length === 0
      ? [{ value: '', label: 'No model configured', disabled: false }]
      : models.map((model) => ({ value: model.id, label: model.displayName || model.id }));
  const branchMapAction = branchMapOpen ? 'Hide branch panel' : 'Show branch panel';

  return (
    <header className="topbar">
      <button
        type="button"
        className="icon-btn menu-btn"
        onClick={onToggleSidebar}
        aria-label="Toggle sidebar"
        title="Toggle sidebar"
        aria-controls="chat-sidebar"
        aria-expanded={sidebarOpen}
      >
        <IconMenu size={18} />
      </button>
      <h1 className="topbar-title" title={title}>{title}</h1>
      {onToggleBranchMap && (
        <button
          type="button"
          className="btn branch-panel-toggle"
          aria-label={branchMapAction}
          title={branchMapAction}
          aria-controls="branch-panel"
          aria-expanded={branchMapOpen}
          onClick={onToggleBranchMap}
        >
          <IconBranch size={15} /> Branches
        </button>
      )}
      <div className="topbar-tools">
        <Select
          label="Chat model"
          value={modelValue ?? ''}
          options={modelOptions}
          onChange={onModelChange}
          disabled={models.length === 0}
        />
        <Select
          label="Reasoning effort"
          value={effortValue}
          options={effortOptions}
          onChange={onEffortChange}
          disabled={effortDisabled || effortOptions.length <= 1}
          className="effort-select"
        />
        <div className="topbar-actions">
          <button
            type="button"
            className="icon-btn theme-toggle"
            title="Toggle light and dark theme"
            onClick={onToggleTheme}
          >
            <IconSun size={16} className="theme-icon-sun" />
            <IconMoon size={16} className="theme-icon-moon" />
          </button>
          <button type="button" className="icon-btn" title="Settings" onClick={onOpenSettings}>
            <IconSettings size={17} />
          </button>
        </div>
      </div>
    </header>
  );
}
