import { useState } from 'react';
import { FiAlertCircle, FiCheck, FiCopy, FiCornerUpLeft, FiExternalLink, FiPhone } from 'react-icons/fi';
import { parseWaText, shorten } from '../../utils/waText.js';
import './waChat.css';

// The insides of a WhatsApp bubble. The same file is in the customer panel
// (components/chat) and the admin panel (components/inbox): change both.

const TAG = { bold: 'strong', italic: 'em', strike: 's' };
const nodes = (list) => list.map((n, i) => {
  if (n.type === 'text') return n.text;
  if (n.type === 'code') return <code key={i} className="wa-code">{n.text}</code>;
  if (n.type === 'link') return <a key={i} className="wa-link" href={n.text} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>{n.text}</a>;
  const Tag = TAG[n.type];
  return <Tag key={i}>{nodes(n.children)}</Tag>;
});

/** Message text with WhatsApp formatting and links; a long one opens with "Read more". */
export function WaText({ text }) {
  const [open, setOpen] = useState(false);
  const short = open ? null : shorten(text);
  return (
    <span className="wa-text">
      {nodes(parseWaText(short ?? text))}
      {short && <> <button type="button" className="wa-more" onClick={(e) => { e.stopPropagation(); setOpen(true); }}>Read more</button></>}
    </span>
  );
}

/** Text with the time and ticks (`meta`) at the bottom right, on the last line when there is room. */
export function WaTextWithMeta({ text, meta }) {
  return <div className="wa-body">{text && <WaText text={text} />}<span className="wa-meta wa-meta-float">{meta}</span></div>;
}

/** A template from its stored parts: bold header, body, grey footer beside the time. */
export function WaTemplate({ parts, meta }) {
  return (
    <>
      {parts.header && <div className="wa-tpl-header"><WaText text={parts.header} /></div>}
      {parts.footer ? (
        <>
          <div className="wa-body"><WaText text={parts.body} /></div>
          <div className="wa-tpl-footer"><span>{parts.footer}</span><span className="wa-meta">{meta}</span></div>
        </>
      ) : <WaTextWithMeta text={parts.body} meta={meta} />}
    </>
  );
}

const ICON = { URL: FiExternalLink, PHONE_NUMBER: FiPhone, COPY_CODE: FiCopy, OTP: FiCopy };
const LABEL = { URL: 'Open link', PHONE_NUMBER: 'Call', COPY_CODE: 'Copy offer code', OTP: 'Copy code' };

/** Full-width buttons under the bubble's text. Links and calls work; a stored code can be copied. */
export function WaButtons({ buttons }) {
  const [copied, setCopied] = useState(null);
  if (!Array.isArray(buttons) || !buttons.length) return null;
  const copy = async (index, code) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(index);
      setTimeout(() => setCopied(null), 1500);
    } catch { /* the browser refused the clipboard */ }
  };
  return (
    <div className="wa-buttons">
      {buttons.map((b, i) => {
        const type = String(b.type || '').toUpperCase();
        const Icon = copied === i ? FiCheck : ICON[type] || FiCornerUpLeft;
        const inside = <><Icon aria-hidden="true" /><span>{copied === i ? 'Copied' : b.text || LABEL[type] || 'Reply'}</span></>;
        const href = type === 'URL' && /^https?:\/\/[^{]+$/i.test(String(b.url || '')) ? b.url
          : type === 'PHONE_NUMBER' && b.phone_number ? `tel:${String(b.phone_number).replace(/[^+\d]/g, '')}` : null;
        if (href) return <a key={i} className="wa-button" href={href} {...(type === 'URL' ? { target: '_blank', rel: 'noopener noreferrer' } : {})} onClick={(e) => e.stopPropagation()}>{inside}</a>;
        if (b.code) return <button key={i} type="button" className="wa-button" onClick={(e) => { e.stopPropagation(); copy(i, b.code); }}>{inside}</button>;
        return <div key={i} className="wa-button">{inside}</div>;
      })}
    </div>
  );
}

/** Below the bubble of a message that was not delivered. */
export function WaFailure({ reason }) {
  return <div className="wa-failure"><FiAlertCircle aria-hidden="true" /><span>{reason}</span></div>;
}
