// The composer lives on a canvas card — right below the message it continues
// from. Enter sends (Shift+Enter inserts a newline). A note explains when
// sending creates a new branch or rewrites an existing message.
import { useEffect, useRef } from 'react';

import { IconClose, IconSend } from './Icons.jsx';
import { McpPicker } from './McpPicker.jsx';

export function Composer({
  text,
  onTextChange,
  onSubmit,
  disabled,
  editing = false,
  onClearEdit,
  branching = false,
  placeholder,
  mcpServers,
  mcpDisabledIds,
  onToggleMcp,
  onOpenSettings,
  autoFocus = true,
  hostKey = '',
}) {
  const textareaRef = useRef(null);

  const grow = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  };

  useEffect(grow, [text]);

  // Focus on host changes, including when switching between empty chats
  // reuses the same composer component.
  useEffect(() => {
    if (autoFocus) {
      textareaRef.current?.focus({ preventScroll: true });
    }
  }, [autoFocus, hostKey]);

  const submit = () => {
    if (disabled || !text.trim()) return;
    onSubmit();
  };

  const onKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  };

  return (
    // Stop propagation so typing, selecting, and popover clicks neither pan
    // the canvas nor register as a click on the host card.
    <div
      className="composer-in-card"
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      {(editing || branching) && (
        <div className="card-composer-note">
          <span>
            {editing
              ? 'Editing — sending rewrites the message as a new branch.'
              : 'New branch — your next message forks from here.'}
          </span>
          {editing && (
            <button
              type="button"
              className="icon-btn"
              onClick={onClearEdit}
              aria-label="Cancel edit"
              title="Cancel edit"
            >
              <IconClose size={13} />
            </button>
          )}
        </div>
      )}
      <div className="composer">
        <textarea
          ref={textareaRef}
          rows={1}
          aria-label="Message"
          placeholder={
            disabled
              ? 'Choose a provider and model in Settings'
              : placeholder ?? 'Message… (Enter to send, Shift+Enter for a new line)'
          }
          value={text}
          disabled={disabled}
          onChange={(event) => onTextChange(event.target.value)}
          onKeyDown={onKeyDown}
        />
        <div className="composer-side">
          <div className="composer-side-left">
            <McpPicker
              servers={mcpServers}
              disabledIds={mcpDisabledIds}
              onToggle={onToggleMcp}
              onOpenSettings={onOpenSettings}
            />
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={submit}
            disabled={disabled || !text.trim()}
            title="Send"
          >
            <IconSend size={14} /> Send
          </button>
        </div>
      </div>
    </div>
  );
}
