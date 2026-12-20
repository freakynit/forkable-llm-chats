// One conversation node as a card on the fork canvas: just the message
// itself — user text or the assistant's reply (reasoning and tool results
// stay in the tree data and are never rendered; while a reply with tool
// calls is still streaming, a one-line "Running tools…" status keeps the
// single card self-explanatory), the usual actions (fork / copy / edit /
// regenerate, plus delete — App asks for confirmation and removes the whole
// subtree), and — when this card is where the conversation continues
// from — the composer rendered right
// on it. The fork button repeats what clicking the card does (make it the
// active tip so its composer opens here) because that click affordance is
// easy to miss; it hides on the card that already hosts the composer.
// Message text is selectable: FlowCanvas lets body drags run as native
// selection instead of zooming, and the click released right after a
// selection never counts as a fork. Cards keep a fixed default width — 45%
// of the canvas, at least
// 400px, passed in by FlowCanvas — so streaming only ever grows them
// downward; the right/bottom edges (and their corner) can be
// dragged to resize, and a card with a manually set height scrolls its
// content. Clicking a card makes it the active tip, so continuing from
// (or forking off) any point in the tree is one click away.
import { memo, useDeferredValue, useEffect, useRef } from 'react';

import {
  IconBranch,
  IconChevronLeft,
  IconChevronRight,
  IconCopy,
  IconEdit,
  IconRefresh,
  IconSparkle,
  IconSpinner,
  IconStop,
  IconTrash,
  IconUser,
} from './Icons.jsx';
import { Markdown } from './Markdown.jsx';

// Clicks on inner controls (buttons, links, the composer, resize handles)
// must not count as "click on the card".
const INTERACTIVE =
  'button, a, summary, textarea, input, select, .composer-in-card, .card-resize-handle';

// Manual-resize floors; below this a card is useless, and dragging can
// always climb back up from here.
const MIN_W = 240;
const MIN_H = 120;

// Dimensions go to the edge layout. Cards use only the box coordinates.
function samePosition(a, b) {
  return a === b || (a.x === b.x && a.y === b.y);
}

function sameSize(a, b) {
  return a === b || (a != null && b != null && a.w === b.w && a.h === b.h);
}

// A card re-renders only when something it draws or a handler it uses
// actually changed. App and FlowCanvas keep the handlers identity-stable
// (latest-ref pattern), so a skipped render never keeps a stale handler —
// which is what lets streaming into one card or typing in the composer
// leave every other card (and its expensive markdown) untouched.
function canvasCardPropsEqual(prev, next) {
  return (
    prev.node === next.node &&
    samePosition(prev.pos, next.pos) &&
    prev.isActive === next.isActive &&
    prev.isLive === next.isLive &&
    prev.activeChildIndex === next.activeChildIndex &&
    prev.composer === next.composer &&
    sameSize(prev.sizeOverride, next.sizeOverride) &&
    prev.minimized === next.minimized &&
    prev.defaultWidth === next.defaultWidth &&
    prev.onResize === next.onResize &&
    prev.onJump === next.onJump &&
    prev.onMeasure === next.onMeasure &&
    prev.onEdit === next.onEdit &&
    prev.onRegenerate === next.onRegenerate &&
    prev.onStop === next.onStop &&
    prev.onSwitchBranch === next.onSwitchBranch &&
    prev.onDelete === next.onDelete &&
    prev.onToast === next.onToast
  );
}

export const CanvasCard = memo(function CanvasCard({
  node,
  pos,
  isActive,
  isLive,
  activeChildIndex,
  composer,
  sizeOverride,
  minimized = false,
  defaultWidth,
  onResize,
  onJump,
  onMeasure,
  onEdit,
  onRegenerate,
  onStop,
  onSwitchBranch,
  onDelete,
  onToast,
}) {
  const ref = useRef(null);
  // True while/until after an edge-drag so the click a resize release
  // dispatches never counts as "click on the card".
  const resizeDraggedRef = useRef(false);
  const isUser = node.role === 'user';
  const streaming = isLive;
  // Let a growing reply's Markdown update on a lower-priority render.
  const deferredContent = useDeferredValue(node.content);
  const displayedContent = streaming && node.content ? deferredContent : node.content;
  const branchCount = node.children.length;

  // Cards size to their content; every size change (streamed text, an
  // opening composer, a manual resize) reflows the tree layout via
  // onMeasure.
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const report = () => onMeasure(node.id, el.offsetWidth, el.offsetHeight);
    report();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(report);
    observer.observe(el);
    return () => observer.disconnect();
  }, [node.id, onMeasure]);

  const showBody = Boolean(displayedContent);
  // A tool loop runs on this card: interim text stays visible while the
  // model's tool calls execute, with a live status in place of guessing
  // from a blinking caret.
  const runningTools = streaming && (node.toolCalls ?? []).some((call) => call.result == null);
  const waiting = streaming && !showBody && !runningTools;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(node.content ?? '');
      onToast('Copied to clipboard.');
    } catch {
      onToast('Clipboard unavailable in this browser.', 'error');
    }
  };

  const jump = (event) => {
    if (resizeDraggedRef.current) return;
    if (event.target.closest?.(INTERACTIVE)) return;
    // A click released right after a drag that selected this card's text
    // is a selection gesture, not a fork.
    const selection = window.getSelection?.();
    if (selection && !selection.isCollapsed) return;
    onJump(node.id);
  };

  // Manual resize from the edges. Mouse deltas arrive in screen pixels
  // while the card lives in world space, so they are divided back by the
  // canvas zoom (on-screen rect width ÷ layout width). The untouched
  // axis keeps whatever the card already had, so each handle only ever
  // edits its own sides.
  const base = { w: sizeOverride?.w ?? null, h: sizeOverride?.h ?? null };
  const startResize = (event, axes) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const el = ref.current;
    const rect = el.getBoundingClientRect();
    const scale = el.offsetWidth > 0 ? rect.width / el.offsetWidth : 1;
    const start = { x: event.clientX, y: event.clientY, w: el.offsetWidth, h: el.offsetHeight };
    const onMove = (move) => {
      resizeDraggedRef.current = true;
      onResize(node.id, {
        w: axes.w
          ? Math.max(MIN_W, Math.round(start.w + (move.clientX - start.x) / scale))
          : base.w,
        h: axes.h
          ? Math.max(MIN_H, Math.round(start.h + (move.clientY - start.y) / scale))
          : base.h,
      });
    };
    const end = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      if (resizeDraggedRef.current) {
        setTimeout(() => {
          resizeDraggedRef.current = false;
        }, 0);
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };

  // Double-click a handle to give that axis back to the default/auto size.
  const resetResize = (event, axes) => {
    event.stopPropagation();
    onResize(node.id, {
      w: axes.w ? null : base.w,
      h: axes.h ? null : base.h,
    });
  };

  const classes = [
    'canvas-card',
    isUser ? 'canvas-card-user' : 'canvas-card-assistant',
    isActive ? 'canvas-card-active' : '',
    isLive ? 'canvas-card-live' : '',
    node.error ? 'canvas-card-errored' : '',
    composer ? 'canvas-card-composing' : '',
    base.h && !minimized ? 'canvas-card-fixed-height' : '',
    minimized ? 'canvas-card-minimized' : '',
  ].join(' ');

  // Preview shown on a minimized card: raw message text with whitespace
  // collapsed, clamped to a few lines by CSS. Enough to read the gist of
  // a card while surveying a dense tree (the full message rides in the
  // hover tooltip); markdown is never parsed here — expanding the card
  // renders it. The cap only trims absurdly long messages; the clamp does
  // the visual cutoff.
  const preview = minimized
    ? (node.content ?? '').replace(/\s+/g, ' ').trim().slice(0, 600)
    : '';

  return (
    <article
      ref={ref}
      className={classes}
      style={{
        left: pos.x,
        top: pos.y,
        width: `${base.w ?? defaultWidth}px`,
        ...(base.h && !minimized ? { height: `${base.h}px` } : {}),
      }}
      data-canvas-node-id={node.id}
      role="button"
      tabIndex={0}
      aria-label={`${isUser ? 'You' : 'Assistant'}: ${(node.content ?? '').slice(0, 80)}`}
      onClick={jump}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        if (event.target !== ref.current) return; // inner controls keep their keys
        event.preventDefault();
        onJump(node.id);
      }}
    >
      <header className="canvas-card-head">
        <span className={`role-icon ${isUser ? '' : 'role-icon-assistant'}`}>
          {isUser ? <IconUser size={15} /> : <IconSparkle size={14} />}
        </span>
        <span className="canvas-role">{isUser ? 'You' : 'Assistant'}</span>
        {!isUser && node.model && (
          <span className="canvas-model" title={node.model}>
            {node.model}
          </span>
        )}
        {streaming && (
          <button
            type="button"
            className="icon-btn canvas-card-stop-btn"
            title="Stop this reply"
            aria-label="Stop this reply"
            onClick={() => onStop(node.id)}
          >
            <IconStop size={13} />
          </button>
        )}
        {branchCount > 1 && (
          <div className="branch-nav" title="Alternative branches at this point">
            <button
              type="button"
              aria-label="Previous branch"
              onClick={() => onSwitchBranch(node.id, -1)}
            >
              <IconChevronLeft size={13} />
            </button>
            <span className="branch-count">
              {activeChildIndex >= 0
                ? `${activeChildIndex + 1}/${branchCount}`
                : `${branchCount} branches`}
            </span>
            <button
              type="button"
              aria-label="Next branch"
              onClick={() => onSwitchBranch(node.id, 1)}
            >
              <IconChevronRight size={13} />
            </button>
          </div>
        )}
      </header>

      {/* Minimized (the canvas toolbar's toggle): the card folds down to
          its header plus a few lines of preview — CSS hides the message
          area and resize handles below, so the card keeps a readable
          sliver of itself and far more of the tree fits on screen. The
          host card keeps its composer. Hover shows the full message via
          the title tooltip. */}
      {minimized && (
        <p className="canvas-card-preview" title={node.content ?? ''}>
          {preview}
        </p>
      )}

      {/* The message area scrolls only when the card has a manually set
          height; otherwise it simply grows with the content. */}
      <div className="canvas-card-scroll">
        {showBody &&
          (isUser ? (
            <div className="canvas-card-body canvas-card-body-user">{node.content}</div>
          ) : (
            <div className="canvas-card-body">
              <Markdown text={displayedContent} />
            </div>
          ))}

        {waiting && (
          <div className="canvas-card-body">
            <div className="typing">
              <span /><span /><span />
            </div>
          </div>
        )}

        {runningTools && (
          <div className="tool-status">
            <IconSpinner size={12} />
            Running tools…
          </div>
        )}

        {(node.notices ?? []).map((notice, index) => (
          <div key={index} className={`notice notice-${notice.level}`}>
            {notice.text}
          </div>
        ))}

        {node.error && !node.content && (
          <div className="message-error">
            {node.error}
            {isUser ? null : (
              <button type="button" className="btn btn-ghost btn-small" onClick={() => onRegenerate(node.id)}>
                <IconRefresh size={13} /> Retry
              </button>
            )}
          </div>
        )}
        {node.error && node.content && (
          <div className="notice notice-warn">Generation stopped: {node.error}</div>
        )}

        <div className="card-actions">
          {!composer && (
            <button
              type="button"
              className="action-btn"
              title="Fork — continue the conversation from this card"
              onClick={() => onJump(node.id)}
            >
              <IconBranch size={13} />
            </button>
          )}
          {showBody && (
            <button type="button" className="action-btn" title="Copy" onClick={copy}>
              <IconCopy size={13} />
            </button>
          )}
          {isUser && (
            <button
              type="button"
              className="action-btn"
              title="Edit — resend as a new branch"
              onClick={() => onEdit(node.id)}
            >
              <IconEdit size={13} />
            </button>
          )}
          {!isUser && !streaming && (
            <button
              type="button"
              className="action-btn"
              title="Regenerate — new reply as a sibling branch"
              onClick={() => onRegenerate(node.id)}
            >
              <IconRefresh size={13} />
            </button>
          )}
          {!streaming && (
            <button
              type="button"
              className="action-btn action-btn-danger"
              title="Delete — removes this card and everything below it"
              onClick={() => onDelete(node.id)}
            >
              <IconTrash size={13} />
            </button>
          )}
        </div>
      </div>

      {composer}

      <div className="card-resize-handles" aria-hidden="true">
        <div
          className="card-resize-handle card-resize-e"
          title="Drag to resize width · double-click to reset"
          onPointerDown={(event) => startResize(event, { w: true })}
          onDoubleClick={(event) => resetResize(event, { w: true })}
        />
        <div
          className="card-resize-handle card-resize-s"
          title="Drag to resize height · double-click to reset"
          onPointerDown={(event) => startResize(event, { h: true })}
          onDoubleClick={(event) => resetResize(event, { h: true })}
        />
        <div
          className="card-resize-handle card-resize-se"
          title="Drag to resize · double-click to reset"
          onPointerDown={(event) => startResize(event, { w: true, h: true })}
          onDoubleClick={(event) => resetResize(event, { w: true, h: true })}
        />
      </div>
    </article>
  );
}, canvasCardPropsEqual);
