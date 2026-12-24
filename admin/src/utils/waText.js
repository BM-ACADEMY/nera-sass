// WhatsApp text in a chat bubble. The same file is in client/src/utils and
// admin/src/utils: change both.

const PATTERN = /```([\s\S]+?)```|`([^`\n]+)`|(https?:\/\/[^\s<>"'`]+)|(?<![\p{L}\p{N}])([*_~])(?=\S)([^\n]*?\S)\4(?![\p{L}\p{N}])/gu;
const MARK = { '*': 'bold', _: 'italic', '~': 'strike' };

/**
 * *bold* _italic_ ~strike~ `code` ```block``` and links as a small tree:
 * [{ type, text }] or [{ type, children }] or [{ type: 'link', text }].
 * The text is only ever shown as text, never as HTML.
 */
export function parseWaText(text) {
  const source = String(text ?? '');
  const out = [];
  let at = 0;
  const plain = (end) => { if (end > at) out.push({ type: 'text', text: source.slice(at, end) }); };
  for (const match of source.matchAll(PATTERN)) {
    const [whole, block, code, link, mark, inner] = match;
    plain(match.index);
    at = match.index + whole.length;
    if (block !== undefined || code !== undefined) out.push({ type: 'code', text: block ?? code });
    else if (link) {
      // The full stop after a link belongs to the sentence.
      const url = link.replace(/[.,!?;:)\]*_~]+$/, '');
      out.push({ type: 'link', text: url });
      at -= link.length - url.length;
    } else out.push({ type: MARK[mark], children: parseWaText(inner) });
  }
  plain(source.length);
  return out;
}

/** The first part of a long text, cut between words; null when it is short enough. */
export function shorten(text, limit = 700) {
  const source = String(text ?? '');
  if (source.length <= limit) return null;
  const cut = source.slice(0, limit);
  const space = cut.search(/\s\S*$/);
  return `${(space > limit * 0.8 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

const MARKETING_LIMIT = 'Meta limited marketing messages to this person. Try again later.';

/**
 * Why a failed message was not delivered, in one short sentence.
 * `known(code)` may return the panel's own sentence for a Meta error number;
 * `raw: true` (staff) shows Meta's words when there is no better sentence.
 */
export function failureReason(message, { known, raw = false } = {}) {
  const error = String(message?.error || '');
  const code = Number(message?.error_code) || null;
  if (code === 131049 || /healthy ecosystem engagement/i.test(error)) return MARKETING_LIMIT;
  const sentence = code && known?.(code);
  if (sentence) return sentence;
  if (raw && error) return error.length > 160 ? `${error.slice(0, 157)}…` : error;
  return 'WhatsApp could not deliver this message.';
}

/** The parts of a sent template, or null for a message without them (never guessed). */
export function templateParts(message) {
  const parts = message?.template_snapshot;
  return parts && (parts.header || parts.body) ? parts : null;
}
