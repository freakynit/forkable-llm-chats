// Fork canvas: the whole conversation tree as message cards on an infinite
// pannable/zoomable surface — and the only chat view. A card shows just its
// message and keeps a fixed default width — 45% of the canvas, at least
// 400px (edges can be dragged to resize) — so streaming only grows cards
// downward; the composer lives on the card the conversation continues from
// (the active tip, any card you click, or the conversation-start card for a
// new root). Clicking a card *is* forking — and it never moves the view:
// only jumps from outside the canvas (sidebar map, branch arrows) center
// their target. The wheel pans, dragging up/down zooms, the toolbar zooms or
// fits the whole tree — or minimizes every card to its header plus a few lines
// of preview and pans to the conversation's start, so a big tree can be
// surveyed from the beginning on one screen.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { visiblePath } from '../state/tree.js';
import { CanvasCard } from './CanvasCard.jsx';
import { Composer } from './Composer.jsx';
import { IconBranch, IconCollapse, IconExpand, IconMaximize, IconMinus, IconPlus, IconStop } from './Icons.jsx';

const GAP_X = 56;
const GAP_Y = 64;
const MIN_SCALE = 0.15;
const MAX_SCALE = 1.5;
const ZOOM_STEP = 1.2;
// Drag zoom is exponential in the vertical distance (so it feels the same at
// any scale): ~100px of upward drag multiplies the scale by ~1.35, and the
// same downward shrinks it by the same factor.
const DRAG_ZOOM_PER_PX = 0.003;
// A press must drift ~5px before it counts as a zoom; anything less still
// lands as a click on the card it started on.
const DRAG_SLOP_SQ = 25;
// Default card width: 45% of the visible canvas, never narrower than
// 400px. Tracked via ResizeObserver so window/sidebar resizes re-flow.
const CARD_WIDTH_SHARE = 0.45;
const CARD_MIN_WIDTH = 400;
// Fallback height used until a card reports its real measured size; the
// matching width estimate comes from the caller (it knows the canvas width).
const ESTIMATE_H = 150;
const START_ID = 'start';
const INITIAL_VIEW = { x: 24, y: 24, scale: 1 };

function viewTransform({ x, y, scale }) {
  return `translate(${x}px, ${y}px) scale(${scale})`;
}

const INITIAL_WORLD_STYLE = { transform: viewTransform(INITIAL_VIEW) };

function clampScale(scale) {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}

function sameTreeStructure(previous, current) {
  if (previous === current) return true;
  const ids = Object.keys(current);
  if (ids.length !== Object.keys(previous).length) return false;
  return ids.every((id) => {
    const before = previous[id];
    const after = current[id];
    return (
      before &&
      before.id === after.id &&
      before.parentId === after.parentId &&
      before.children === after.children &&
      before.createdAt === after.createdAt
    );
  });
}

// Tidy tree layout over *measured* card sizes: leaves take sequential
// horizontal slots, a parent sits centered over its children (clamped so it
// never overlaps the subtree to its left), and children hang below their
// parent's bottom edge — so the surface stays readable even when cards vary
// wildly in height. Returns each node's box plus the world bounds.
function layoutTree(nodes, sizes, { showStart = false, estimateW = CARD_MIN_WIDTH } = {}) {
  const sizeOf = (id) => sizes.get(id) ?? { w: estimateW, h: ESTIMATE_H };
  const positions = new Map();
  let cursor = 0;
  let maxX = 0;
  let maxY = 0;

  const walk = (id, y) => {
    const node = nodes[id];
    if (!node) return;
    const size = sizeOf(id);
    const startX = cursor;
    const kids = (node.children ?? []).filter((childId) => nodes[childId]);

    if (kids.length === 0) {
      positions.set(id, { x: startX, y, w: size.w, h: size.h });
      cursor = startX + size.w + GAP_X;
    } else {
      let firstLeft = Infinity;
      let lastRight = startX;
      for (const childId of kids) {
        walk(childId, y + size.h + GAP_Y);
        const child = positions.get(childId);
        firstLeft = Math.min(firstLeft, child.x);
        lastRight = Math.max(lastRight, child.x + child.w);
      }
      const x = Math.max((firstLeft + lastRight) / 2 - size.w / 2, startX);
      positions.set(id, { x, y, w: size.w, h: size.h });
      cursor = Math.max(cursor, x + size.w + GAP_X);
    }

    const pos = positions.get(id);
    maxX = Math.max(maxX, pos.x + pos.w);
    maxY = Math.max(maxY, pos.y + pos.h);
  };

  Object.values(nodes)
    .filter((node) => !node.parentId)
    .sort((a, b) => a.createdAt - b.createdAt)
    .forEach((root) => walk(root.id, 0));

  // The virtual "conversation start" card sits left of the forest whenever
  // the composer targets it (a brand-new chat, or editing the first message).
  let startBox = null;
  if (showStart) {
    const w = sizes.get(START_ID)?.w ?? estimateW;
    const h = sizes.get(START_ID)?.h ?? ESTIMATE_H;
    const minX = positions.size
      ? Math.min(...[...positions.values()].map((pos) => pos.x))
      : 0;
    startBox = { x: positions.size ? minX - w - GAP_X : 0, y: 0, w, h };
    maxX = Math.max(maxX, startBox.x + w);
    maxY = Math.max(maxY, h);
  }

  return { positions, startBox, width: maxX, height: maxY };
}

function layoutEdges(nodes, layout, activeIds) {
  const edges = [];
  for (const node of Object.values(nodes)) {
    const from = node.parentId ? layout.positions.get(node.parentId) : layout.startBox;
    const to = layout.positions.get(node.id);
    if (!from || !to) continue;
    const x1 = from.x + from.w / 2;
    const y1 = from.y + from.h;
    const x2 = to.x + to.w / 2;
    const y2 = to.y - 2;
    const bend = Math.min(48, (y2 - y1) / 2);
    edges.push({
      id: node.parentId ? node.id : `${START_ID}-${node.id}`,
      d: `M ${x1} ${y1} C ${x1} ${y1 + bend}, ${x2} ${y2 - bend}, ${x2} ${y2}`,
      isActive: activeIds.has(node.id),
    });
  }
  return edges;
}

export function FlowCanvas({
  conversation,
  streamingNodeIds,
  onStop,
  flash = null,
  onJump,
  composerText,
  onComposerText,
  onSend,
  composerDisabled,
  editing,
  onClearEdit,
  mcpServers,
  mcpDisabledIds,
  onToggleMcp,
  onOpenSettings,
  onEdit,
  onRegenerate,
  onSwitchBranch,
  onDelete,
  onToast,
}) {
  const outerRef = useRef(null);
  const worldRef = useRef(null);
  const zoomLabelRef = useRef(null);
  const viewRef = useRef(INITIAL_VIEW);
  const viewFrameRef = useRef(null);
  // Gestures update the transform once per frame without rendering the
  // card tree. Keep the newest coordinates so wheel deltas accumulate.
  const updateView = useCallback((next) => {
    viewRef.current = next;
    if (viewFrameRef.current !== null) return;
    viewFrameRef.current = requestAnimationFrame(() => {
      viewFrameRef.current = null;
      const world = worldRef.current;
      if (!world) return;
      const transform = viewTransform(viewRef.current);
      if (world.style.transform !== transform) world.style.transform = transform;
      const zoomLabel = zoomLabelRef.current;
      const zoomText = `${Math.round(viewRef.current.scale * 100)}%`;
      if (zoomLabel && zoomLabel.textContent !== zoomText) zoomLabel.textContent = zoomText;
    });
  }, []);

  useEffect(() => () => {
    if (viewFrameRef.current !== null) {
      cancelAnimationFrame(viewFrameRef.current);
      viewFrameRef.current = null;
    }
  }, []);

  const suppressClickRef = useRef(false);
  // True between a card click and the reveal effects that click triggers:
  // clicking a card never re-centers the view — the card is already under
  // the cursor, so "revealing" it would jerk an already-good view.
  const cardClickRef = useRef(false);
  // Latest conversation/jump callback for the identity-stable card-click
  // handler below: memoized cards skip re-renders, so their handlers must
  // not depend on per-render closures.
  const conversationRef = useRef(conversation);
  conversationRef.current = conversation;
  const onJumpRef = useRef(onJump);
  onJumpRef.current = onJump;

  // Visible canvas width, so the default card width (45% of it, min 400px)
  // follows window and sidebar resizes.
  const [canvasW, setCanvasW] = useState(null);

  useEffect(() => {
    const el = outerRef.current;
    if (!el) return undefined;
    const report = () => setCanvasW(el.clientWidth);
    report();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(report);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Measured card boxes (ResizeObserver-driven) keep the layout honest as
  // cards grow with streamed text or an open composer.
  const [sizes, setSizes] = useState(() => new Map());
  const sizesRef = useRef(sizes);
  sizesRef.current = sizes;
  const onMeasure = useCallback((id, w, h) => {
    const current = sizesRef.current.get(id);
    if (current && Math.abs(current.w - w) < 1 && Math.abs(current.h - h) < 1) return;
    setSizes((prev) => {
      const next = new Map(prev);
      next.set(id, { w, h });
      return next;
    });
  }, []);

  // Card sizes the user set by dragging an edge (node id -> { w, h }, null
  // meaning "leave the axis at its default"). Survives conversation switches
  // within the session since node ids are unique.
  const [manualSizes, setManualSizes] = useState(() => new Map());
  const onManualResize = useCallback((id, size) => {
    setManualSizes((prev) => {
      const next = new Map(prev);
      if (size.w == null && size.h == null) next.delete(id);
      else next.set(id, { w: size.w, h: size.h });
      return next;
    });
  }, []);

  // "Minimize all cards": every card folds down to its header plus a
  // few lines of preview so far more of the tree fits on screen;
  // toggling again restores the full cards. A per-conversation viewing
  // mode — switching chats always brings full cards back. The composer
  // host keeps its composer either way, so composing (and forking by
  // clicking a minimized card) still works while minimized.
  const [minimized, setMinimized] = useState(false);

  useEffect(() => {
    setMinimized(false);
  }, [conversation.id]);

  // Content patches preserve parent/child links. Reuse the previous nodes
  // for geometry, while cards always receive their current node content.
  const layoutNodesRef = useRef(conversation.nodes);
  const layoutNodes = useMemo(() => {
    if (!sameTreeStructure(layoutNodesRef.current, conversation.nodes)) {
      layoutNodesRef.current = conversation.nodes;
    }
    return layoutNodesRef.current;
  }, [conversation.nodes]);
  const nodeCount = Object.keys(layoutNodes).length;
  // The composer host: the active tip, or the conversation start when the
  // tree is empty / the first message is being rewritten.
  const hostId = conversation.nodes[conversation.activeLeafId]
    ? conversation.activeLeafId
    : null;
  const showStart = hostId === null;
  const hostNode = hostId ? conversation.nodes[hostId] : null;
  const branching = hostNode
    ? hostNode.children.length > 0
    : nodeCount > 0;
  const singleReplyId = streamingNodeIds.size === 1 ? streamingNodeIds.values().next().value : null;

  const defaultCardW = canvasW
    ? Math.max(CARD_MIN_WIDTH, Math.round(canvasW * CARD_WIDTH_SHARE))
    : CARD_MIN_WIDTH;

  const layout = useMemo(
    () => layoutTree(layoutNodes, sizes, { showStart, estimateW: defaultCardW }),
    [layoutNodes, sizes, showStart, defaultCardW],
  );
  const layoutRef = useRef(layout);
  layoutRef.current = layout;

  const activePath = useMemo(
    () => visiblePath(layoutNodes, conversation.activeLeafId),
    [layoutNodes, conversation.activeLeafId],
  );
  const activeIds = useMemo(
    () => new Set(activePath.map((node) => node.id)),
    [activePath],
  );
  // node id -> the child the active path follows there (drives the ‹ i/n › label)
  const activeChildOf = useMemo(() => {
    const map = new Map();
    activePath.forEach((node, index) => {
      const next = activePath[index + 1];
      if (next) map.set(node.id, next.id);
    });
    return map;
  }, [activePath]);
  const edges = useMemo(
    () => layoutEdges(layoutNodes, layout, activeIds),
    [layoutNodes, layout, activeIds],
  );

  // Pans the canvas home to the conversation's start: the virtual start
  // card when the composer hosts there (empty chat, or rewriting the
  // first message — that also keeps the composer on screen), otherwise
  // the first root card. Anchored at the top-left (like the app's initial
  // view) rather than centered — the tree only grows right and down, so
  // the survey begins with the most of it on screen. The start position
  // never moves when cards shrink, so panning before the resize reflow
  // lands exact.
  const focusStart = useCallback(() => {
    const outer = outerRef.current;
    if (!outer) return;
    const layoutNow = layoutRef.current;
    const roots = Object.values(conversationRef.current.nodes)
      .filter((node) => !node.parentId)
      .sort((a, b) => a.createdAt - b.createdAt);
    const box = layoutNow.startBox ?? (roots.length ? layoutNow.positions.get(roots[0].id) : null);
    if (!box) return;
    const { scale } = viewRef.current;
    updateView({ scale, x: INITIAL_VIEW.x - box.x * scale, y: INITIAL_VIEW.y - box.y * scale });
  }, [updateView]);

  // Entering the survey view starts the reader at the conversation's
  // start; leaving it keeps the view wherever the reader panned to.
  const toggleMinimized = useCallback(() => {
    const next = !minimized;
    setMinimized(next);
    if (next) focusStart();
  }, [minimized, focusStart]);

  const fitView = useCallback(() => {
    const el = outerRef.current;
    if (!el) return;
    const { width, height } = layoutRef.current;
    const vw = el.clientWidth;
    const vh = el.clientHeight;
    if (vw === 0 || vh === 0) return;
    if (width === 0 || height === 0) {
      updateView(INITIAL_VIEW);
      return;
    }
    // Fit never zooms in past 100% — a small tree (or a lone start card)
    // simply centers at natural size instead of filling the screen.
    const scale = Math.min(1, clampScale(Math.min((vw - 48) / width, (vh - 48) / height)));
    updateView({
      scale,
      x: (vw - width * scale) / 2,
      y: (vh - height * scale) / 2,
    });
  }, [updateView]);

  // Center a box only when it (mostly) sits outside the viewport, so jumps
  // and composer moves never disturb a view that already shows the target.
  const ensureVisible = useCallback((box) => {
    const outer = outerRef.current;
    const v = viewRef.current;
    if (!outer || !box) return;
    const margin = 60;
    const left = v.x + box.x * v.scale;
    const top = v.y + box.y * v.scale;
    const right = left + box.w * v.scale;
    const bottom = top + box.h * v.scale;
    if (
      left >= margin &&
      top >= margin &&
      right <= outer.clientWidth - margin &&
      bottom <= outer.clientHeight - margin
    ) {
      return;
    }
    updateView({
      ...v,
      x: outer.clientWidth / 2 - (box.x + box.w / 2) * v.scale,
      y: outer.clientHeight / 2 - (box.y + box.h / 2) * v.scale,
    });
  }, [updateView]);

  // Fit on conversation switch — twice, because cards report their real
  // sizes a frame after mount, and the second fit lands on true bounds. As
  // the tree grows (send, regenerate, fork) the composer host is pulled into
  // view instead of refitting the whole world.
  useEffect(() => {
    fitView();
    const timer = setTimeout(fitView, 60);
    return () => clearTimeout(timer);
  }, [conversation.id, fitView]);

  // Keep whatever hosts the composer on screen as the tree grows (send,
  // regenerate, fork) or moves (edit root → the start card) — except when
  // the host was reached by clicking its card: that one is already under
  // the cursor, so revealing it would jerk the view. The flag is consumed
  // by the flash effect below (it always runs after a card click).
  useEffect(() => {
    if (cardClickRef.current) return;
    if (hostId) {
      ensureVisible(layoutRef.current.positions.get(hostId));
    } else {
      ensureVisible(layoutRef.current.startBox);
    }
  }, [nodeCount, hostId, ensureVisible]);

  // Wheel pan: native listener (non-passive) so scrolling over the canvas
  // never scrolls the page. Wheel deltas move the view directly — down/right
  // scroll reveals content further down/right — with line- and page-mode
  // deltas converted to pixels so mice and trackpads feel alike.
  // Card-internal scrollers (code blocks, the composer textarea) scroll
  // natively instead.
  useEffect(() => {
    const el = outerRef.current;
    if (!el) return;
    const onWheel = (event) => {
      if (event.target instanceof Element && event.target.closest('pre, textarea')) return;
      event.preventDefault();
      // deltaMode 1 counts lines (≈33px), 2 counts pages, not pixels.
      const unit = event.deltaMode === 1 ? 33 : event.deltaMode === 2 ? el.clientHeight : 1;
      const dx = event.deltaX * unit;
      const dy = event.deltaY * unit;
      const v = viewRef.current;
      updateView({ ...v, x: v.x - dx, y: v.y - dy });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [updateView]);

  const zoomBy = useCallback((factor) => {
    const el = outerRef.current;
    if (!el) return;
    const cx = el.clientWidth / 2;
    const cy = el.clientHeight / 2;
    const v = viewRef.current;
    const scale = clampScale(v.scale * factor);
    const ratio = scale / v.scale;
    updateView({ scale, x: cx - (cx - v.x) * ratio, y: cy - (cy - v.y) * ratio });
  }, [updateView]);

  // Drag up/down to zoom, anchored where the drag began; a drag that actually
  // moved suppresses the click dispatched right after pointerup, so releasing
  // over a card does not fork it. Presses that start in the composer or on a
  // card's message text (both are selectable) never zoom — dragging there
  // selects text instead.
  const onPointerDown = (event) => {
    if (event.button !== 0) return;
    if (
      event.target instanceof Element &&
      event.target.closest('textarea, input, .mcp-popover, .canvas-card-body')
    ) {
      return;
    }
    const rect = outerRef.current.getBoundingClientRect();
    const v = viewRef.current;
    const start = {
      x: event.clientX,
      y: event.clientY,
      px: event.clientX - rect.left,
      py: event.clientY - rect.top,
      viewX: v.x,
      viewY: v.y,
      scale: v.scale,
      moved: false,
    };
    const onMove = (move) => {
      const dx = move.clientX - start.x;
      const dy = move.clientY - start.y;
      if (!start.moved && dx * dx + dy * dy > DRAG_SLOP_SQ) start.moved = true;
      if (!start.moved) return;
      const scale = clampScale(start.scale * Math.exp(-dy * DRAG_ZOOM_PER_PX));
      const ratio = scale / start.scale;
      updateView({
        scale,
        x: start.px - (start.px - start.viewX) * ratio,
        y: start.py - (start.py - start.viewY) * ratio,
      });
    };
    const end = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      if (start.moved) {
        suppressClickRef.current = true;
        setTimeout(() => {
          suppressClickRef.current = false;
        }, 0);
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };

  // Jump feedback: replay a short highlight on the card and pull it into
  // frame when it came from outside the canvas (sidebar map, branch
  // arrows, global search). A plain click on the card itself keeps the
  // view perfectly still — it only flashes — and consumes the flag so
  // later real jumps reveal again. Jumps that switch conversation race the
  // switch-fit effect (which re-fits at 0 ms and again at 60 ms once real
  // card sizes land), so a short delayed reveal runs after it and leaves
  // the target card centered.
  useEffect(() => {
    if (!flash?.nodeId) return;
    const outer = outerRef.current;
    if (!outer) return;
    const card = outer.querySelector(`[data-canvas-node-id="${flash.nodeId}"]`);
    if (card) {
      card.classList.remove('canvas-card-flash');
      void card.offsetWidth;
      card.classList.add('canvas-card-flash');
    }
    let timer = null;
    if (!cardClickRef.current) {
      const reveal = () => ensureVisible(layoutRef.current.positions.get(flash.nodeId));
      reveal();
      timer = setTimeout(reveal, 90);
    }
    cardClickRef.current = false;
    return () => clearTimeout(timer);
  }, [flash, ensureVisible]);

  // Identity-stable card-click handler (see the refs above): a memoized
  // card that skips re-renders keeps pointing at this same function, and it
  // reads the *current* conversation and jump callback at click time.
  const jumpFromCard = useCallback((nodeId) => {
    if (suppressClickRef.current) return;
    if (nodeId === conversationRef.current.activeLeafId) return; // already composing here
    cardClickRef.current = true; // clicks never move the view
    onJumpRef.current?.(nodeId);
  }, []);

  // The single composer instance, rendered inside whichever card hosts it.
  const composer = (
    <Composer
      text={composerText}
      onTextChange={onComposerText}
      onSubmit={onSend}
      disabled={composerDisabled}
      editing={Boolean(editing)}
      onClearEdit={onClearEdit}
      branching={branching}
      placeholder={showStart ? (nodeCount === 0 ? 'Start the conversation…' : 'New opening message…') : undefined}
      mcpServers={mcpServers}
      mcpDisabledIds={mcpDisabledIds}
      onToggleMcp={onToggleMcp}
      onOpenSettings={onOpenSettings}
      hostKey={`${conversation.id}:${hostId ?? START_ID}`}
    />
  );

  return (
    <>
      <section
        className="canvas"
        ref={outerRef}
        onPointerDown={onPointerDown}
        aria-label="Conversation fork canvas"
      >
        <div className="canvas-world" ref={worldRef} style={INITIAL_WORLD_STYLE}>
          <svg
            className="canvas-edges"
            width={Math.max(layout.width, 1)}
            height={Math.max(layout.height, 1)}
            aria-hidden="true"
          >
            <defs>
              <marker
                id="fc-arrow"
                markerWidth="6"
                markerHeight="6"
                viewBox="0 0 10 10"
                refX="8.5"
                refY="5"
                orient="auto-start-reverse"
                fill="var(--canvas-connector)"
              >
                <path d="M 0 1 L 9.5 5 L 0 9 z" />
              </marker>
              <marker
                id="fc-arrow-active"
                markerWidth="6"
                markerHeight="6"
                viewBox="0 0 10 10"
                refX="8.5"
                refY="5"
                orient="auto-start-reverse"
                fill="var(--accent)"
              >
                <path d="M 0 1 L 9.5 5 L 0 9 z" />
              </marker>
            </defs>
            {edges.map((edge) => (
              <path
                key={edge.id}
                d={edge.d}
                className={edge.isActive ? 'canvas-edge canvas-edge-active' : 'canvas-edge'}
                markerEnd={edge.isActive ? 'url(#fc-arrow-active)' : 'url(#fc-arrow)'}
              />
            ))}
          </svg>

          {showStart && (
            <StartCard
              pos={layout.startBox}
              nodeCount={nodeCount}
              composer={composer}
              onMeasure={onMeasure}
              width={defaultCardW}
            />
          )}

          {[...layout.positions.entries()].map(([id, pos]) => {
            const node = conversation.nodes[id];
            if (!node) return null;
            const activeChild = activeChildOf.get(id);
            return (
              <CanvasCard
                key={id}
                node={node}
                pos={pos}
                isActive={activeIds.has(id)}
                isLive={streamingNodeIds.has(id)}
                activeChildIndex={activeChild ? node.children.indexOf(activeChild) : -1}
                composer={hostId === id ? composer : null}
                sizeOverride={manualSizes.get(id) ?? null}
                minimized={minimized}
                defaultWidth={defaultCardW}
                onResize={onManualResize}
                onJump={jumpFromCard}
                onMeasure={onMeasure}
                onEdit={onEdit}
                onRegenerate={onRegenerate}
                onStop={onStop}
                onSwitchBranch={onSwitchBranch}
                onDelete={onDelete}
                onToast={onToast}
              />
            );
          })}
        </div>
      </section>
      <footer className="canvas-footer">
        <p className="canvas-hint">
          Scroll to pan · Drag vertically to zoom
        </p>
        <div className="canvas-toolbar" role="group" aria-label="Canvas controls">
          {singleReplyId && (
            <button
              type="button"
              className="canvas-stop-btn"
              title="Stop generating"
              aria-label="Stop generating"
              onClick={() => onStop(singleReplyId)}
            >
              <IconStop size={12} />
            </button>
          )}
          <button
            type="button"
            className="canvas-minimize-btn"
            title={minimized ? 'Show full cards' : 'Minimize all cards'}
            aria-label={minimized ? 'Show full cards' : 'Minimize all cards'}
            aria-pressed={minimized}
            onClick={toggleMinimized}
          >
            {minimized ? <IconExpand size={15} /> : <IconCollapse size={15} />}
          </button>
          <button
            type="button"
            title="Zoom out"
            aria-label="Zoom out"
            onClick={() => zoomBy(1 / ZOOM_STEP)}
          >
            <IconMinus size={15} />
          </button>
          <span className="canvas-zoom" ref={zoomLabelRef} aria-label="Canvas zoom">100%</span>
          <button type="button" title="Zoom in" aria-label="Zoom in" onClick={() => zoomBy(ZOOM_STEP)}>
            <IconPlus size={15} />
          </button>
          <button type="button" title="Fit whole tree" aria-label="Fit whole tree" onClick={fitView}>
            <IconMaximize size={15} />
            <span className="canvas-fit-label">Fit tree</span>
          </button>
        </div>
      </footer>
    </>
  );
}

// Virtual root of the conversation: shown when the composer targets the very
// start (empty chat, or rewriting the first message). Sending from it grows
// a new root branch, so even the opening prompt stays forkable.
function StartCard({ pos, nodeCount, composer, onMeasure, width }) {
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const report = () => onMeasure(START_ID, el.offsetWidth, el.offsetHeight);
    report();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(report);
    observer.observe(el);
    return () => observer.disconnect();
  }, [onMeasure]);

  return (
    <article
      ref={ref}
      className="canvas-card canvas-card-start canvas-card-composing"
      style={{ left: pos.x, top: pos.y, width: `${width}px` }}
      data-canvas-node-id={START_ID}
      aria-label="Conversation start"
    >
      <header className="canvas-card-head">
        <span className="role-icon">
          <IconBranch size={16} />
        </span>
        <span className="canvas-role">Conversation start</span>
      </header>
      <p className="canvas-start-note">
        {nodeCount === 0
          ? 'Send your first message to start the conversation tree.'
          : 'Send a message to start a separate branch from the beginning.'}
      </p>
      {composer}
    </article>
  );
}
