// The little markdown the assistant uses: lists and **bold**. Everything else is plain text.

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

/** A line as parts: [{ text, bold }]. */
export const partsOf = (text) => String(text).split(/(\*\*[^*]+\*\*)/).filter(Boolean)
  .map((part) => (/^\*\*[^*]+\*\*$/.test(part) ? { text: part.slice(2, -2), bold: true } : { text: part, bold: false }));
