import { Children, memo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import rehypeHighlight from 'rehype-highlight';
import rehypeKatex from 'rehype-katex';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';

// remark-math only speaks $ delimiters, but LLMs commonly emit classic LaTeX
// \(…\) / \[…\] instead, so those are converted before parsing — outside code
// spans and fenced blocks, where LaTeX samples must stay literal. Single-$
// math is disabled on purpose: prose like "costs $5 and $10" must never be
// mangled, and $$…$$ covers both inline and display math.
const CODE_CHUNK = /(```[\s\S]*?(?:```|$)|`[^`\n]*`)/g;

// Shared with the HTML export (htmlExport.js), which renders node content
// through this same normalization before its own markdown pass.
export function normalizeMathDelimiters(text) {
  return text
    .split(CODE_CHUNK)
    .map((chunk, index) =>
      index % 2 === 1
        ? chunk
        : chunk
            .replace(/\\\[([\s\S]+?)\\\]/g, (_, body) => `$$\n${body}\n$$`)
            .replace(/\\\(([\s\S]+?)\\\)/g, (_, body) => `$$${body}$$`),
    )
    .join('');
}

// Configure the same Markdown pipeline for every card.
const REMARK_PLUGINS = [[remarkMath, { singleDollarTextMath: false }], remarkGfm];
const REHYPE_PLUGINS = [rehypeKatex, rehypeHighlight];
const COMPONENTS = { pre: CodeShell };

// Memoized on purpose: a full markdown pass (GFM + math + syntax
// highlighting) is expensive, so it re-runs only when `text` actually
// changed — typing in the composer or streaming into another card must
// never re-parse this card.
export const Markdown = memo(function Markdown({ text }) {
  return (
    <div className="markdown">
      <ReactMarkdown
        remarkPlugins={REMARK_PLUGINS}
        rehypePlugins={REHYPE_PLUGINS}
        components={COMPONENTS}
      >
        {normalizeMathDelimiters(text ?? '')}
      </ReactMarkdown>
    </div>
  );
});

// Also used by the HTML export (htmlExport.js) so exported code blocks carry
// the same header + copy-button shell as live cards.
export function CodeShell({ children }) {
  const preRef = useRef(null);
  const [copied, setCopied] = useState(false);

  const child = Children.toArray(children)[0];
  const className = child?.props?.className ?? '';
  const language = /language-([\w+-]+)/.exec(className)?.[1] ?? 'text';

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(preRef.current?.innerText ?? '');
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard permission denied; the user can still select manually.
    }
  };

  return (
    <div className="code-shell">
      <div className="code-head">
        <span>{language}</span>
        <button type="button" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>
      </div>
      <pre ref={preRef}>{children}</pre>
    </div>
  );
}
