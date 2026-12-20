export function AppearanceTab({ settings, setSettings }) {
  const theme = settings.appearance.theme || 'system';

  const setTheme = (value) =>
    setSettings((prev) => ({
      ...prev,
      appearance: { ...prev.appearance, theme: value === 'system' ? '' : value },
    }));

  const options = [
    { value: 'system', label: 'System', hint: 'Follows your OS preference' },
    { value: 'dark', label: 'Dark', hint: '' },
    { value: 'light', label: 'Light', hint: '' },
  ];

  return (
    <div className="settings-body">
      <section className="settings-section">
        <h3>Theme</h3>
        <div className="theme-cards">
          {options.map((option) => (
            <button
              key={option.value}
              type="button"
              className={`theme-card ${theme === option.value ? 'theme-card-active' : ''}`}
              onClick={() => setTheme(option.value)}
            >
              <span className={`theme-swatch theme-swatch-${option.value}`} />
              <span>{option.label}</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
