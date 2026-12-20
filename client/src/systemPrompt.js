// The app's built-in system prompt, sent with every conversation.
// The renderer (components/Markdown.jsx) treats single-$ runs as literal
// prose on purpose ("costs $5 and $10" must never be mangled), so models
// have to be told to use $$…$$ (or \(…\) / \[…\], which the renderer
// converts) for all math instead.

export const DEFAULT_SYSTEM_PROMPT =
  'When writing math in Markdown, delimit every expression with $$…$$ — for both inline and display math — ' +
  'or \\(…\\) / \\[…\\]. Never delimit math with single dollar signs ($…$); they render as literal text.';

// Built-in prompt first, then any user-configured prompt from Settings.
export function composeSystemPrompt(custom) {
  return [DEFAULT_SYSTEM_PROMPT, custom?.trim()].filter(Boolean).join('\n\n');
}
