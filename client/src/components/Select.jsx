export function Select({ value, onChange, options, disabled = false, className = '', label }) {
  return (
    <select
      className={`select ${className}`}
      value={value ?? ''}
      disabled={disabled}
      aria-label={label}
      onChange={(event) => onChange(event.target.value)}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value} disabled={option.disabled}>
          {option.label}
        </option>
      ))}
    </select>
  );
}
