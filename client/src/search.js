// Global search across all conversations: case-insensitive substring match
// over conversation titles and every card's message text. Results carry a
// windowed snippet around the first hit so the sidebar can show context,
// and the nodeId lets the app jump straight to the matching card.
const MAX_RESULTS = 50;
const SNIPPET_RADIUS = 48;

export function searchConversations(conversations, query) {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];

  const results = [];
  const ordered = [...conversations].sort((a, b) => b.updatedAt - a.updatedAt);
  for (const conv of ordered) {
    if (results.length >= MAX_RESULTS) break;
    const title = conv.title || 'New chat';

    if (title.toLowerCase().includes(needle)) {
      results.push({
        convId: conv.id,
        convTitle: title,
        nodeId: null,
        kind: 'title',
        snippet: snippetAround(title, title.toLowerCase().indexOf(needle), needle.length),
      });
    }

    for (const node of Object.values(conv.nodes)) {
      if (results.length >= MAX_RESULTS) break;
      const content = typeof node.content === 'string' ? node.content : '';
      const at = content.toLowerCase().indexOf(needle);
      if (at < 0) continue;
      results.push({
        convId: conv.id,
        convTitle: title,
        nodeId: node.id,
        kind: 'message',
        role: node.role,
        snippet: snippetAround(content, at, needle.length),
      });
    }
  }
  return results;
}

// A short window around the match: { before, match, after } with ellipses
// when the original text continues on either side.
function snippetAround(text, at, length) {
  const start = Math.max(0, at - SNIPPET_RADIUS);
  const end = Math.min(text.length, at + length + SNIPPET_RADIUS);
  return {
    before: (start > 0 ? '…' : '') + text.slice(start, at),
    match: text.slice(at, at + length),
    after: text.slice(at + length, end) + (end < text.length ? '…' : ''),
  };
}
