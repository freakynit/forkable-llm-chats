// Inline SVG icon set (stroke style, 24-unit viewbox, currentColor).
const base = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
};

function Svg({ size = 16, children, ...props }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" {...props}>
      {children}
    </svg>
  );
}

export function IconPlus(props) {
  return (
    <Svg {...props}>
      <path {...base} d="M12 5v14M5 12h14" />
    </Svg>
  );
}

export function IconTrash(props) {
  return (
    <Svg {...props}>
      <path {...base} d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" />
    </Svg>
  );
}

export function IconSettings(props) {
  return (
    <Svg {...props}>
      <path {...base} d="M4 7h16M4 12h16M4 17h16" />
      <circle {...base} cx="9" cy="7" r="2" fill="var(--bg-elev)" />
      <circle {...base} cx="15" cy="12" r="2" fill="var(--bg-elev)" />
      <circle {...base} cx="8" cy="17" r="2" fill="var(--bg-elev)" />
    </Svg>
  );
}

export function IconSend(props) {
  return (
    <Svg {...props}>
      <path {...base} d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7Z" />
    </Svg>
  );
}

export function IconStop(props) {
  return (
    <Svg {...props}>
      <rect x="6.5" y="6.5" width="11" height="11" rx="2" fill="currentColor" />
    </Svg>
  );
}

export function IconCopy(props) {
  return (
    <Svg {...props}>
      <rect {...base} x="9" y="9" width="12" height="12" rx="2" />
      <path {...base} d="M5 15V5a2 2 0 0 1 2-2h10" />
    </Svg>
  );
}

export function IconBranch(props) {
  return (
    <Svg {...props}>
      <circle {...base} cx="6" cy="5" r="2.2" />
      <circle {...base} cx="6" cy="19" r="2.2" />
      <circle {...base} cx="18" cy="9" r="2.2" />
      <path {...base} d="M6 7.2v9.6M18 11.2c0 4-3.4 6-8.5 6.8M6 7.2c6.5 0 12 1.4 12 1.8" />
    </Svg>
  );
}

export function IconMessage(props) {
  return (
    <Svg {...props}>
      <path {...base} d="M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-6 4V6a2 2 0 0 1 2-2Z" />
    </Svg>
  );
}

export function IconUser(props) {
  return (
    <Svg {...props}>
      <circle {...base} cx="12" cy="8" r="3.5" />
      <path {...base} d="M5 20v-1a7 7 0 0 1 14 0v1" />
    </Svg>
  );
}

export function IconSparkle(props) {
  return (
    <Svg {...props}>
      <path {...base} d="M12 2l2.7 7.3L22 12l-7.3 2.7L12 22l-2.7-7.3L2 12l7.3-2.7L12 2Z" />
    </Svg>
  );
}

export function IconEdit(props) {
  return (
    <Svg {...props}>
      <path {...base} d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </Svg>
  );
}

export function IconRefresh(props) {
  return (
    <Svg {...props}>
      <path {...base} d="M21 12a9 9 0 1 1-2.6-6.3M21 3v6h-6" />
    </Svg>
  );
}

export function IconSun(props) {
  return (
    <Svg {...props}>
      <circle {...base} cx="12" cy="12" r="4" />
      <path {...base} d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </Svg>
  );
}

export function IconMoon(props) {
  return (
    <Svg {...props}>
      <path {...base} d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
    </Svg>
  );
}

export function IconClose(props) {
  return (
    <Svg {...props}>
      <path {...base} d="M18 6 6 18M6 6l12 12" />
    </Svg>
  );
}

export function IconChevronLeft(props) {
  return (
    <Svg {...props}>
      <path {...base} d="M15 18l-6-6 6-6" />
    </Svg>
  );
}

export function IconChevronRight(props) {
  return (
    <Svg {...props}>
      <path {...base} d="M9 6l6 6-6 6" />
    </Svg>
  );
}

export function IconTool(props) {
  return (
    <Svg {...props}>
      <path {...base} d="M14.7 6.3a4.5 4.5 0 0 0-6 6L3 18l3 3 5.7-5.7a4.5 4.5 0 0 0 6-6L14.9 12l-2.9-2.9 2.7-2.8Z" />
    </Svg>
  );
}

export function IconAlert(props) {
  return (
    <Svg {...props}>
      <path {...base} d="M12 3 2 20h20L12 3ZM12 10v4M12 17.5v.5" />
    </Svg>
  );
}

export function IconCheck(props) {
  return (
    <Svg {...props}>
      <path {...base} d="M4 12.5 9.5 18 20 6" />
    </Svg>
  );
}

export function IconEye(props) {
  return (
    <Svg {...props}>
      <path {...base} d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z" />
      <circle {...base} cx="12" cy="12" r="3" />
    </Svg>
  );
}

export function IconEyeOff(props) {
  return (
    <Svg {...props}>
      <path {...base} d="M3 3l18 18M10.6 10.6a3 3 0 0 0 4.2 4.2M6.7 6.7C4 8.4 2 12 2 12s3.5 6 10 6c1.9 0 3.5-.5 4.9-1.2M9.9 5.2A9.8 9.8 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-2.3 3.1" />
    </Svg>
  );
}

export function IconMenu(props) {
  return (
    <Svg {...props}>
      <path {...base} d="M4 7h16M4 12h16M4 17h16" />
    </Svg>
  );
}

export function IconSpinner(props) {
  return (
    <Svg {...props} className={`spin ${props.className ?? ''}`}>
      <path {...base} d="M12 3a9 9 0 1 0 9 9" />
    </Svg>
  );
}

export function IconMinus(props) {
  return (
    <Svg {...props}>
      <path {...base} d="M5 12h14" />
    </Svg>
  );
}

export function IconMaximize(props) {
  return (
    <Svg {...props}>
      <path {...base} d="M9 4H4v5M15 4h5v5M4 15v5h5M20 15v5h-5" />
    </Svg>
  );
}

export function IconSearch(props) {
  return (
    <Svg {...props}>
      <circle {...base} cx="11" cy="11" r="6.5" />
      <path {...base} d="M20 20l-4.2-4.2" />
    </Svg>
  );
}

// Double chevrons: the toolbar's minimize-all toggle (up = cards fold to
// their headers) and its inverse (down = cards unfold).
export function IconCollapse(props) {
  return (
    <Svg {...props}>
      <path {...base} d="M6 13.5l6-6 6 6M6 19.5l6-6 6 6" />
    </Svg>
  );
}

export function IconExpand(props) {
  return (
    <Svg {...props}>
      <path {...base} d="M6 10.5l6 6 6-6M6 4.5l6 6 6-6" />
    </Svg>
  );
}

// Tray with a down arrow — bring chats in from a file.
export function IconImport(props) {
  return (
    <Svg {...props}>
      <path {...base} d="M12 3v11M7.5 9.5 12 14l4.5-4.5" />
      <path {...base} d="M4 16.5v1.5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-1.5" />
    </Svg>
  );
}

// Tray with an up arrow — send chats out to a file.
export function IconExport(props) {
  return (
    <Svg {...props}>
      <path {...base} d="M12 14V3M7.5 7.5 12 3l4.5 4.5" />
      <path {...base} d="M4 16.5v1.5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-1.5" />
    </Svg>
  );
}
