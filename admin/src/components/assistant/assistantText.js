// The little markdown the assistant uses: lists, **bold** and [links](/to/a/page).
// Everything else is plain text.

const BULLET = /^\s*[-*•]\s+(.+)$/;
const NUMBERED = /^\s*\d+[.)]\s+(.+)$/;

/** Text as blocks: { type: 'text', text } or { type: 'ul' | 'ol', items }. */
export function blocksOf(text) {
  const blocks = [];
  for (const line of String(text || '').split('\n')) {
    const bullet = BULLET.exec(line);
    const item = bullet || NUMBERED.exec(line);
    const last = blocks.at(-1);
    if (item) {
      const type = bullet ? 'ul' : 'ol';
      if (last?.type === type) last.items.push(item[1]);
      else blocks.push({ type, items: [item[1]] });
    } else if (line.trim()) {
      if (last?.type === 'text' && last.open) last.text += `\n${line.trim()}`;
      else blocks.push({ type: 'text', text: line.trim(), open: true });
    } else if (last) {
      last.open = false; // a blank line ends the paragraph
    }
  }
  return blocks.map(({ type, text: body, items }) => (type === 'text' ? { type, text: body } : { type, items }));
}

/** A page of this panel, such as /developer/api-keys: never another site. */
export const isPagePath = (path) => typeof path === 'string' && /^\/[a-z0-9_-]+(\/[a-z0-9_-]+)*$/i.test(path);

const LINK = /^\[([^[\]]+)\]\(([^()\s]+)\)$/;
/** A line as parts: [{ text, bold, path? }]. A link to anywhere but a page of this panel stays text. */
export const partsOf = (text) => String(text).split(/(\*\*[^*]+\*\*|\[[^[\]]+\]\([^()\s]+\))/).filter(Boolean).flatMap((part) => {
  if (/^\*\*[^*]+\*\*$/.test(part)) return partsOf(part.slice(2, -2)).map((inner) => ({ ...inner, bold: true }));
  const link = LINK.exec(part);
  if (!link) return [{ text: part, bold: false }];
  return [isPagePath(link[2]) ? { text: link[1], bold: false, path: link[2] } : { text: link[1], bold: false }];
});
