// Branch map: a compact SVG overview of the conversation tree. Dots are
// colored by role (you / assistant); the visible path is highlighted,
// clicking a node jumps the view there, and the area can be dragged to pan
// when heavy branching outgrows the panel. Each dot carries an oversized
// invisible hit circle so small trackpad jitter still lands the click
// instead of turning into a drag.
import { useRef } from 'react';

import { visiblePath } from '../state/tree.js';
import { IconBranch } from './Icons.jsx';

const ROW_HEIGHT = 32;
const INDENT = 14;

export function TreeMap({ conversation, onJump, streamingNodeIds }) {
  const scrollRef = useRef(null);
  const clickSuppressedRef = useRef(false);

  // Drag to pan: mouse/pen drags scroll the container (touch keeps native
  // scrolling). A drag that actually moved suppresses the click dispatched
  // right after pointerup, so releasing over a node does not jump the view.
  const onPointerDown = (event) => {
    const el = scrollRef.current;
    if (!el || event.button !== 0 || event.pointerType === 'touch') return;
    const start = {
      x: event.clientX,
      y: event.clientY,
      left: el.scrollLeft,
      top: el.scrollTop,
      moved: false,
    };
    const onMove = (move) => {
      const dx = move.clientX - start.x;
      const dy = move.clientY - start.y;
      if (!start.moved && dx * dx + dy * dy > 25) start.moved = true;
      if (!start.moved) return;
      el.scrollLeft = start.left - dx;
      el.scrollTop = start.top - dy;
    };
    const end = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      if (start.moved) {
        clickSuppressedRef.current = true;
        setTimeout(() => {
          clickSuppressedRef.current = false;
        }, 0);
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };

  const jumpTo = (id) => {
    if (!clickSuppressedRef.current) onJump(id);
  };

  const rows = [];
  const positions = new Map();

  const walk = (id, depth) => {
    const node = conversation.nodes[id];
    if (!node) return;
    positions.set(id, { x: 14 + depth * INDENT, y: rows.length * ROW_HEIGHT + 16, node });
    rows.push({ id, parentId: node.parentId });
    for (const childId of node.children) {
      walk(childId, depth + 1);
    }
  };

  Object.values(conversation.nodes)
    .filter((node) => !node.parentId)
    .sort((a, b) => a.createdAt - b.createdAt)
    .forEach((root) => walk(root.id, 0));

  if (rows.length === 0) return null;

  const activeIds = new Set(
    visiblePath(conversation.nodes, conversation.activeLeafId).map((node) => node.id),
  );

  const width = Math.max(...rows.map((row) => positions.get(row.id).x)) + 142;
  const height = rows.length * ROW_HEIGHT;
  // Draw the active route above any shared stretches of inactive connectors.
  const edgeRows = [
    ...rows.filter(({ id }) => !activeIds.has(id)),
    ...rows.filter(({ id }) => activeIds.has(id)),
  ];

  return (
    <section className="tree-map">
      <h2 className="tree-title"><IconBranch size={16} /> Branches</h2>
      <div className="tree-legend">
        <span className="tree-legend-item">
          <span className="tree-legend-dot tree-user-dot" />You
        </span>
        <span className="tree-legend-item">
          <span className="tree-legend-dot tree-assistant-dot" />Assistant
        </span>
      </div>
      <div className="tree-scroll" ref={scrollRef} onPointerDown={onPointerDown}>
        <svg width={width} height={height} role="group" aria-label="Conversation branch map">
          {edgeRows.map(({ id, parentId }) => {
            const point = positions.get(id);
            const parentPoint = parentId ? positions.get(parentId) : null;
            if (!parentPoint) return null;
            return (
              <path
                key={`edge-${id}`}
                d={`M ${parentPoint.x} ${parentPoint.y} V ${point.y} H ${point.x}`}
                className={activeIds.has(id) ? 'tree-edge tree-edge-active' : 'tree-edge'}
              />
            );
          })}
          {rows.map(({ id }) => {
            const { x, y, node } = positions.get(id);
            const isActive = activeIds.has(id);
            const classes = [
              'tree-node',
              node.role === 'user' ? 'tree-user' : 'tree-assistant',
              isActive ? 'tree-node-active' : '',
              streamingNodeIds.has(id) ? 'tree-node-live' : '',
            ].join(' ');
            const label = node.role === 'user' ? 'You' : 'Assistant';
            const content = (node.content ?? '').replace(/\s+/g, ' ').trim();
            const snippet = content.length > 17 ? `${content.slice(0, 17).trimEnd()}…` : content;
            const current = id === conversation.activeLeafId;
            return (
              <g
                key={id}
                className="tree-g"
                role="button"
                tabIndex={0}
                aria-label={content ? `${label}: ${content.slice(0, 80)}` : label}
                aria-current={current ? 'true' : undefined}
                onClick={() => jumpTo(id)}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' && event.key !== ' ') return;
                  event.preventDefault();
                  onJump(id);
                }}
              >
                <title>{content ? `${label}: ${content.slice(0, 80)}` : label}</title>
                <rect className="tree-row" x={x - 10} y={y - 13} width={148} height={26} rx={5} />
                <circle cx={x} cy={y} r={4.5} className={classes} pointerEvents="none" />
                <circle cx={x} cy={y} r={11} className="tree-hit" />
                <text className="tree-label" x={x + 12} y={y} dominantBaseline="central">
                  {snippet || label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <p className="tree-hint">Click a message to jump · drag to pan</p>
    </section>
  );
}
