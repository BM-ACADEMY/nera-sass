import { useCallback, useEffect, useRef, useState } from 'react';
import logoMark from '../../assets/gn-logo-mark.png';

// One looping WhatsApp conversation: who sends, what, and how long they "type" first.
const SCRIPT = [
  { from: 'them', text: 'Hi! Slot available today?', time: '5:02 PM', wait: 900, type: 1300 },
  { from: 'ai', text: 'Yes! 5:30 PM is open today. Shall I book it for you?', time: '5:02 PM', wait: 450, type: 1600 },
  { from: 'them', text: 'Yes, confirm 5:30 PM!', time: '5:03 PM', wait: 1000, type: 1300 },
  { from: 'ai', text: 'Booked ✅ See you at 5:30 PM, Priya.', time: '5:03 PM', wait: 400, type: 1300, toast: true },
];

// Our own small line-icon doodles about leads and WhatsApp (chat, phone, calendar,
// rupee, bell, megaphone, chart, ticks, bot, send...)
// tiled over the green wave, the way a chat wallpaper sits behind messages.
const DOODLE = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><g transform="translate(18 17) rotate(20) scale(0.62) translate(-12 -12)"><path d="M4 5h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 4v-4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/><path d="M7 10h10M7 13h6"/></g><g transform="translate(218 17) rotate(20) scale(0.62) translate(-12 -12)"><path d="M4 5h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 4v-4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/><path d="M7 10h10M7 13h6"/></g><g transform="translate(55 20) rotate(0) scale(0.78) translate(-12 -12)"><path d="M3 21h18"/><rect x="5" y="12" width="3" height="6"/><rect x="11" y="8" width="3" height="10"/><rect x="17" y="4" width="3" height="14"/></g><g transform="translate(95 20) rotate(-18) scale(0.62) translate(-12 -12)"><path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.5"/></g><g transform="translate(139 16) rotate(-18) scale(0.78) translate(-12 -12)"><path d="M5 3h4l2 5-3 2a12 12 0 0 0 6 6l2-3 5 2v4a2 2 0 0 1-2 2A18 18 0 0 1 3 5a2 2 0 0 1 2-2z"/></g><g transform="translate(179 23) rotate(-18) scale(0.62) translate(-12 -12)"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/></g><g transform="translate(42 61) rotate(-18) scale(0.78) translate(-12 -12)"><rect x="5" y="8" width="14" height="11" rx="4"/><path d="M12 4v4"/><circle cx="12" cy="3" r="1"/><circle cx="9.5" cy="13" r="1"/><circle cx="14.5" cy="13" r="1"/></g><g transform="translate(81 55) rotate(-10) scale(0.62) translate(-12 -12)"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M8 15l2 2 4-4"/></g><g transform="translate(121 56) rotate(8) scale(0.62) translate(-12 -12)"><path d="M12 22s7-7 7-12a7 7 0 0 0-14 0c0 5 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/></g><g transform="translate(160 61) rotate(14) scale(0.78) translate(-12 -12)"><path d="M12 20s-8-5-8-11a4 4 0 0 1 8-1 4 4 0 0 1 8 1c0 6-8 11-8 11z"/></g><g transform="translate(196 61) rotate(20) scale(0.62) translate(-12 -12)"><path d="M7 4h10M7 8h10M7 4h3a4 4 0 0 1 0 8H7l8 8"/></g><g transform="translate(-4 61) rotate(20) scale(0.62) translate(-12 -12)"><path d="M7 4h10M7 8h10M7 4h3a4 4 0 0 1 0 8H7l8 8"/></g><g transform="translate(18 100) rotate(-18) scale(0.78) translate(-12 -12)"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></g><g transform="translate(55 97) rotate(20) scale(0.78) translate(-12 -12)"><path d="M3 11l18-8-8 18-2-8z"/></g><g transform="translate(99 98) rotate(14) scale(0.7) translate(-12 -12)"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/></g><g transform="translate(138 97) rotate(-10) scale(0.78) translate(-12 -12)"><path d="M2 13l4 4 8-9M10 15l2 2 8-9"/></g><g transform="translate(183 96) rotate(0) scale(0.78) translate(-12 -12)"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></g><g transform="translate(-17 96) rotate(0) scale(0.78) translate(-12 -12)"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></g><g transform="translate(40 138) rotate(8) scale(0.7) translate(-12 -12)"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></g><g transform="translate(81 136) rotate(14) scale(0.7) translate(-12 -12)"><path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.3 6L12 16.4 6.6 19.4l1.3-6L3.4 9.3l6-.7z"/></g><g transform="translate(116 138) rotate(8) scale(0.7) translate(-12 -12)"><path d="M3 4h3l2 11h11l2-8H7"/><circle cx="9" cy="19" r="1.5"/><circle cx="17" cy="19" r="1.5"/></g><g transform="translate(154 142) rotate(14) scale(0.78) translate(-12 -12)"><path d="M3 10v4h4l8 5V5L7 10z"/><path d="M18 9a4 4 0 0 1 0 6"/></g><g transform="translate(3 143) rotate(0) scale(0.78) translate(-12 -12)"><path d="M12 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2z"/></g><g transform="translate(203 143) rotate(0) scale(0.78) translate(-12 -12)"><path d="M12 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2z"/></g><g transform="translate(18 180) rotate(8) scale(0.62) translate(-12 -12)"><path d="M4 5h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 4v-4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/><path d="M7 10h10M7 13h6"/></g><g transform="translate(64 184) rotate(8) scale(0.78) translate(-12 -12)"><path d="M3 21h18"/><rect x="5" y="12" width="3" height="6"/><rect x="11" y="8" width="3" height="10"/><rect x="17" y="4" width="3" height="14"/></g><g transform="translate(102 176) rotate(20) scale(0.7) translate(-12 -12)"><path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.5"/></g><g transform="translate(142 185) rotate(8) scale(0.7) translate(-12 -12)"><path d="M5 3h4l2 5-3 2a12 12 0 0 0 6 6l2-3 5 2v4a2 2 0 0 1-2 2A18 18 0 0 1 3 5a2 2 0 0 1 2-2z"/></g><g transform="translate(183 184) rotate(0) scale(0.62) translate(-12 -12)"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/></g><g transform="translate(-17 184) rotate(0) scale(0.62) translate(-12 -12)"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/></g></svg>`)}")`;
const WAVE_MASK = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 900" preserveAspectRatio="none"><path d="M295,0 C205,82 225,185 315,232 C175,305 155,450 245,548 C130,635 95,780 145,900 L640,900 L640,0 Z" fill="#000"/></svg>')}")`;

const SPRING = 'cubic-bezier(0.34, 1.45, 0.64, 1)';
const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';
const INK = '#0d1b14';

const STYLES = `
  @keyframes gn-row-in { from { grid-template-rows: 0fr; } to { grid-template-rows: 1fr; } }
  @keyframes gn-pop-l { 0% { opacity: 0; transform: translate(-14px, 10px) scale(0.6); } 60% { opacity: 1; } 100% { opacity: 1; transform: none; } }
  @keyframes gn-pop-r { 0% { opacity: 0; transform: translate(14px, 10px) scale(0.6); } 60% { opacity: 1; } 100% { opacity: 1; transform: none; } }
  @keyframes gn-dot { 0%, 60%, 100% { transform: translateY(0); opacity: 0.4; } 30% { transform: translateY(-4px); opacity: 1; } }
  @keyframes gn-tick { from { stroke-dashoffset: 24; } to { stroke-dashoffset: 0; } }
  @keyframes gn-shine { from { transform: translateX(-120%); } to { transform: translateX(320%); } }
  @keyframes gn-float { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-4px); } }
  @keyframes gn-glow { 0%, 100% { opacity: 0.35; transform: scale(1); } 50% { opacity: 0.9; transform: scale(1.35); } }
  @keyframes gn-talk { 0%, 100% { transform: scaleY(0.35); } 50% { transform: scaleY(1); } }
  @keyframes gn-flow { to { stroke-dashoffset: -22; } }
  @keyframes gn-draw { 0% { stroke-dashoffset: 1; opacity: 1; } 55% { stroke-dashoffset: 0; opacity: 1; } 90% { stroke-dashoffset: 0; opacity: 1; } 100% { stroke-dashoffset: 0; opacity: 0; } }
  @keyframes gn-tip { 0%, 50% { opacity: 0; } 58%, 90% { opacity: 1; } 100% { opacity: 0; } }
  @keyframes gn-sparkle { 0%, 100% { transform: scale(1) rotate(0deg); opacity: 0.9; } 50% { transform: scale(1.18) rotate(12deg); opacity: 1; } }
  .gn-row { display: grid; animation: gn-row-in 420ms ${EASE_OUT} both; }
  .gn-row > div { min-height: 0; }
  .gn-pop-l { animation: gn-pop-l 520ms ${SPRING} both; transform-origin: 0% 100%; }
  .gn-pop-r { animation: gn-pop-r 520ms ${SPRING} both; transform-origin: 100% 100%; }
  .gn-tick path { stroke-dasharray: 24; animation: gn-tick 380ms ease-out both; }
`;

function Ticks({ read }) {
  return (
    <svg viewBox="0 0 18 11" className="gn-tick ml-1 inline-block h-[10px] w-[16px] align-[-1px]">
      <path d="M1 6l3 3 6-7" fill="none" stroke={read ? '#53bdeb' : '#8696a0'} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" style={{ transition: 'stroke 300ms ease' }} />
      {read && <path d="M7 8.6l0.6 0.4 6-7" fill="none" stroke="#53bdeb" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  );
}

function Bubble({ from, children }) {
  const ai = from === 'ai';
  return (
    <div className="gn-row">
      <div className={`flex ${ai ? 'justify-end' : 'justify-start'} pb-1.5`}>
        <div
          className={`${ai ? 'gn-pop-r rounded-tr-[3px] bg-[#d9fdd3]' : 'gn-pop-l rounded-tl-[3px] bg-white'} relative max-w-[80%] overflow-hidden rounded-[10px] px-2.5 pb-1 pt-1.5 text-[12px] leading-snug text-[#111b21] shadow-[0_1px_1px_rgba(11,20,26,0.12),0_6px_14px_-6px_rgba(11,20,26,0.18)]`}
        >
          {children}
        </div>
      </div>
    </div>
  );
}

function LiveChat({ onToast, onTyping, reduced }) {
  const [shown, setShown] = useState(reduced ? SCRIPT.length : 0);
  const [typing, setTyping] = useState(null); // 'them' | 'ai' | null
  const [read, setRead] = useState(reduced ? SCRIPT.length : 0);
  const [round, setRound] = useState(0);

  useEffect(() => { onTyping(typing); }, [typing, onTyping]);

  useEffect(() => {
    if (reduced) { onToast(true); return undefined; }
    let alive = true;
    const timers = [];
    const later = (ms, fn) => new Promise((res) => timers.push(setTimeout(() => { if (alive) { fn?.(); res(); } }, ms)));
    (async () => {
      while (alive) {
        for (let i = 0; i < SCRIPT.length && alive; i += 1) {
          const m = SCRIPT[i];
          await later(m.wait);
          setTyping(m.from);
          await later(m.type);
          setTyping(null);
          setShown(i + 1);
          if (m.from === 'them') await later(450, () => setRead(i + 1));
          else later(1000, () => setRead(i + 1));
          if (m.toast) later(450, () => onToast(true));
        }
        await later(6500);
        // Clear and start the next round
        setShown(0); setRead(0); onToast(false); setRound((r) => r + 1);
      }
    })();
    return () => { alive = false; timers.forEach(clearTimeout); };
  }, [reduced, onToast]);

  return (
    <div className="flex h-full w-full flex-col overflow-hidden" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      {/* Contact header */}
      <div className="flex items-center gap-2.5 border-b border-black/5 bg-white px-4 py-2">
        <div className="relative">
          <div className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full border border-black/5 bg-white">
            <img src={logoMark} alt="" className="h-5 w-5 object-contain" />
          </div>
          <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-[#25d366]" />
        </div>
        <div className="leading-tight">
          <div className="text-[12.5px] font-bold text-[#0d1b14]">Getnera</div>
          <div key={typing || 'idle'} className="h-[14px] text-[10.5px] font-medium text-[#15803d]" style={{ animation: `gn-pop-l 300ms ${EASE_OUT} both` }}>
            {typing === 'them' ? 'typing…' : typing === 'ai' ? 'Getnera AI is replying…' : 'online'}
          </div>
        </div>
      </div>

      {/* Messages: newest at the bottom; each new row grows, so older ones glide up */}
      <div
        key={round}
        className="relative flex flex-1 flex-col justify-end overflow-hidden px-3 pt-2"
        style={{ background: '#efeae2', backgroundImage: 'radial-gradient(rgba(13,27,20,0.05) 1px, transparent 1px)', backgroundSize: '14px 14px' }}
      >
        {SCRIPT.slice(0, shown).map((m, i) => (
          <Bubble key={i} from={m.from}>
            {m.from === 'ai' && <div className="mb-0.5 text-[10px] font-bold text-[#15803d]">Getnera AI</div>}
            <span>{m.text}</span>
            <span className="float-right ml-2 mt-1 whitespace-nowrap text-[9.5px] text-[#667781]">
              {m.time}{m.from === 'ai' && <Ticks read={read > i} />}
            </span>
            {m.from === 'ai' && (
              <span className="pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/60 to-transparent" style={{ animation: 'gn-shine 900ms ease-out 200ms both' }} />
            )}
          </Bubble>
        ))}
        {typing && (
          <Bubble key={`t${shown}`} from={typing}>
            <span className="flex items-center gap-1 px-1 py-1">
              {[0, 150, 300].map((d) => (
                <span key={d} className="h-1.5 w-1.5 rounded-full bg-[#667781]" style={{ animation: `gn-dot 1s infinite ${d}ms` }} />
              ))}
            </span>
          </Bubble>
        )}
      </div>

      {/* Composer */}
      <div className="flex items-center gap-2 bg-[#f0f2f5] px-2.5 py-1.5">
        <div className="flex h-7 flex-1 items-center rounded-full bg-white px-3 text-[11px] text-[#8696a0]">Message</div>
        <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#25d366]">
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5"><path d="M12 15a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-2.1A7 7 0 0 0 19 12h-2z" fill="#fff" /></svg>
        </div>
      </div>
    </div>
  );
}

// One eye: dark oval, pupil drift toward the cursor, two catch-lights.
function Eye({ cx, cy, look, closed }) {
  return (
    <g style={{ transformBox: 'fill-box', transformOrigin: 'center', transform: closed ? 'scaleY(0.1)' : 'scaleY(1)', transition: 'transform 90ms ease-in-out' }}>
      <ellipse cx={cx} cy={cy} rx="10.5" ry="12.5" fill={INK} />
      <g style={{ transform: `translate(${look.x}px, ${look.y}px)`, transition: 'transform 90ms ease-out' }}>
        <circle cx={cx} cy={cy} r="6" fill="#1f3a2c" />
        <circle cx={cx + 3.2} cy={cy - 4} r="3.4" fill="#fff" />
        <circle cx={cx - 3} cy={cy + 3.6} r="1.5" fill="#fff" opacity="0.85" />
      </g>
    </g>
  );
}

function Robot({ eye, talking, happy }) {
  const look = { x: eye.x * 0.55, y: eye.y * 0.55 };
  return (
    <g transform="translate(244, 92)">
      {/* Idle float for the head only; paws stay on the card */}
      <g style={{ animation: 'gn-float 3.4s ease-in-out infinite' }}>
        <g style={{ transformOrigin: '92px 120px', transform: `rotate(${eye.tilt}deg)`, transition: 'transform 220ms ease-out' }}>
          {/* Antenna with a breathing glow */}
          <path d="M92 50 C92 40 92 34 92 26" stroke={INK} strokeWidth="5" strokeLinecap="round" fill="none" />
          <circle cx="92" cy="17" r="13" fill="#3ddc84" style={{ transformOrigin: '92px 17px', animation: 'gn-glow 2.2s ease-in-out infinite' }} />
          <circle cx="92" cy="17" r="9.5" fill="#3ddc84" stroke={INK} strokeWidth="4" />
          <circle cx="89" cy="14" r="2.6" fill="#fff" opacity="0.9" />

          {/* Ears */}
          <rect x="14" y="80" width="22" height="44" rx="11" fill="url(#gn-hand)" stroke={INK} strokeWidth="4.5" />
          <rect x="148" y="80" width="22" height="44" rx="11" fill="url(#gn-hand)" stroke={INK} strokeWidth="4.5" />
          <rect x="21" y="92" width="8" height="20" rx="4" fill="#3ddc84" opacity={talking ? 1 : 0.55} style={{ transition: 'opacity 200ms' }} />
          <rect x="155" y="92" width="8" height="20" rx="4" fill="#3ddc84" opacity={talking ? 1 : 0.55} style={{ transition: 'opacity 200ms' }} />

          {/* Head */}
          <rect x="28" y="46" width="128" height="108" rx="44" fill="url(#gn-head)" stroke={INK} strokeWidth="4.5" />
          <path d="M54 58c16-7 44-8 66-4" fill="none" stroke="#fff" strokeOpacity="0.3" strokeWidth="5" strokeLinecap="round" />

          {/* Face plate */}
          <rect x="42" y="66" width="100" height="66" rx="28" fill="url(#gn-visor)" />
          <rect x="42" y="66" width="100" height="66" rx="28" fill="none" stroke={INK} strokeOpacity="0.18" strokeWidth="2" />

          {/* Cheeks */}
          <ellipse cx="56" cy="112" rx="7" ry="4" fill="#3ddc84" opacity={happy ? 0.55 : 0.28} style={{ transition: 'opacity 300ms' }} />
          <ellipse cx="128" cy="112" rx="7" ry="4" fill="#3ddc84" opacity={happy ? 0.55 : 0.28} style={{ transition: 'opacity 300ms' }} />

          <Eye cx={74} cy={96} look={look} closed={false} />
          <Eye cx={110} cy={96} look={look} closed={false} />

          {/* Mouth: smile, big grin when booked, talking while the AI replies */}
          {talking ? (
            <ellipse cx="92" cy="118" rx="6" ry="4.5" fill={INK} style={{ transformBox: 'fill-box', transformOrigin: 'center', animation: 'gn-talk 260ms ease-in-out infinite' }} />
          ) : happy ? (
            <path d="M82 113c4 9 16 9 20 0z" fill={INK} stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
          ) : (
            <path d="M84 115c4 5 12 5 16 0" fill="none" stroke="#25b463" strokeWidth="4" strokeLinecap="round" />
          )}
        </g>
      </g>

      {/* Paws rest on the card edge */}
      <g>
        {[46, 138].map((x) => (
          <g key={x}>
            <ellipse cx={x} cy="152" rx="19" ry="12" fill="url(#gn-hand)" stroke={INK} strokeWidth="4.5" />
            <path d={`M${x - 6} 146v5M${x + 1} 145v6M${x + 8} 146v5`} stroke={INK} strokeWidth="2.5" strokeLinecap="round" opacity="0.7" />
          </g>
        ))}
      </g>

    </g>
  );
}

/**
 * Right-side art on the login screen: a green wave, a live WhatsApp chat and a
 * Getnera robot whose eyes follow the cursor and who covers them while the
 * password is typed.
 */
export default function LoginSideArt() {
  const svgRef = useRef(null);
  const [eye, setEye] = useState({ x: 0, y: 0, tilt: 0 });
  const [toast, setToast] = useState(false);
  const [saved, setSaved] = useState(false);
  const [typing, setTyping] = useState(null);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (mq?.matches) {
      setReducedMotion(true);
      return undefined;
    }
    const onMove = (e) => {
      const el = svgRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      // Eyes sit around (65%, 34%) of the 520x560 illustration
      const cx = rect.left + rect.width * 0.65;
      const cy = rect.top + rect.height * 0.34;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      const dist = Math.hypot(dx, dy) || 1;
      const strength = Math.min(1, dist / 260);
      setEye({
        x: (dx / dist) * 7 * strength,
        y: (dy / dist) * 7 * strength,
        tilt: Math.max(-4, Math.min(4, (dx / 450) * 4)),
      });
    };
    window.addEventListener('mousemove', onMove, { passive: true });
    return () => window.removeEventListener('mousemove', onMove);
  }, []);

  // The calendar card follows the booked card a moment later
  useEffect(() => {
    if (!toast) { setSaved(false); return undefined; }
    const id = setTimeout(() => setSaved(true), reducedMotion ? 0 : 1300);
    return () => clearTimeout(id);
  }, [toast, reducedMotion]);

  const onToast = useCallback((v) => setToast(v), []);
  const onTyping = useCallback((v) => setTyping(v), []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-y-0 right-0 hidden w-[44%] overflow-hidden lg:block xl:w-[46%]"
    >
      <style>{STYLES}</style>

      <svg viewBox="0 0 640 900" preserveAspectRatio="none" className="h-full w-full">
        <path d="M250,0 C165,90 190,195 275,245 C140,320 120,460 210,555 C95,645 60,785 110,900 L640,900 L640,0 Z" fill="#d7f5e3" />
        <path d="M295,0 C205,82 225,185 315,232 C175,305 155,450 245,548 C130,635 95,780 145,900 L640,900 L640,0 Z" fill="#25b463" />
      </svg>
      {/* Doodle wallpaper, clipped to the green wave */}
      <div
        className="absolute inset-0"
        style={{
          backgroundImage: DOODLE,
          backgroundSize: '200px 200px',
          opacity: 0.18,
          WebkitMaskImage: WAVE_MASK,
          maskImage: WAVE_MASK,
          WebkitMaskSize: '100% 100%',
          maskSize: '100% 100%',
        }}
      />

      <svg
        ref={svgRef}
        viewBox="0 0 520 560"
        overflow="visible"
        className="absolute bottom-0 right-0 h-auto w-[86%] max-w-[500px] overflow-visible"
      >
        <defs>
          <marker id="gn-ah" viewBox="0 0 12 12" refX="8.6" refY="6" markerWidth="18" markerHeight="18" markerUnits="userSpaceOnUse" orient="auto">
            <path d="M3 2.5 L9 6 L3 9.5" fill="none" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </marker>
          <filter id="gn-card-shadow" x="-20%" y="-30%" width="140%" height="180%"><feDropShadow dx="0" dy="6" stdDeviation="8" floodColor="#0d1b14" floodOpacity="0.14" /></filter>
          <filter id="gn-arrow-shadow" x="-30%" y="-30%" width="160%" height="160%">
            <feDropShadow dx="0" dy="1" stdDeviation="1.6" floodColor="#0d1b14" floodOpacity="0.6" />
          </filter>
          <linearGradient id="gn-head" x1="0" y1="0" x2="0.4" y2="1">
            <stop offset="0" stopColor="#3f5448" />
            <stop offset="0.55" stopColor="#1e2e26" />
            <stop offset="1" stopColor={INK} />
          </linearGradient>
          <linearGradient id="gn-visor" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="1" stopColor="#e3f5ea" />
          </linearGradient>
          <filter id="gn-soft" x="-20%" y="-20%" width="140%" height="150%">
            <feDropShadow dx="0" dy="18" stdDeviation="18" floodColor="#0d1b14" floodOpacity="0.22" />
            <feDropShadow dx="0" dy="2" stdDeviation="2" floodColor="#0d1b14" floodOpacity="0.12" />
          </filter>
          <linearGradient id="gn-mitt" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#e9faf0" />
            <stop offset="1" stopColor="#b9ebcc" />
          </linearGradient>
          <linearGradient id="gn-hand" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="1" stopColor="#dcf1e4" />
          </linearGradient>
        </defs>

        {/* Sparkles */}
        <g style={{ transformOrigin: '40px 500px', animation: reducedMotion ? 'none' : 'gn-sparkle 3.2s ease-in-out infinite' }}>
          <path d="M40 475c2.6 15.5 9.5 22.4 25 25-15.5 2.6-22.4 9.5-25 25-2.6-15.5-9.5-22.4-25-25 15.5-2.6 22.4-9.5 25-25z" fill="#ffffff" />
        </g>
        <g style={{ transformOrigin: '428px 91px', animation: reducedMotion ? 'none' : 'gn-sparkle 3.8s ease-in-out 1.1s infinite' }}>
          <path d="M428 72c2 12 7 17 19 19-12 2-17 7-19 19-2-12-7-17-19-19 12-2 17-7 19-19z" fill={INK} />
        </g>

        {/* Booked message -> "Lead booked" card -> "Added to Google Calendar" card */}
        <g filter="url(#gn-arrow-shadow)" style={{ opacity: 1, transition: 'opacity 300ms ease' }}>
          <path d="M140.4 377.9 L139.8 374.9 L139.2 372.0 L138.6 369.0 L138.0 366.1 L137.3 363.1 L136.7 360.1 L136.1 357.2 L135.5 354.2 L134.8 351.3 L134.1 348.4 L133.4 345.5 L132.7 342.6 L132.0 339.7 L131.2 336.8 L130.5 333.9 L129.7 331.1 L128.8 328.3 L127.9 325.5 L127.0 322.7 L126.1 319.9 L125.1 317.1 L124.1 314.4 L123.1 311.7 L122.0 309.0 L120.9 306.3 L119.7 303.7 L118.5 301.0 L117.2 298.4 L115.9 295.8 L114.6 293.3 L113.2 290.7 L111.8 288.2 L110.3 285.8 L108.8 283.3 L107.2 280.9 L105.6 278.4 L104.0 276.1 L102.3 273.7 L100.5 271.4 L98.8 269.1 L96.9 266.8 L95.1 264.5 L93.2 262.3 L91.2 260.0 L89.3 257.9 L87.2 255.7 L85.2 253.5 L83.1 251.4 L81.0 249.3 L78.8 247.2 L76.7 245.1 L74.5 243.1 L72.2 241.0 L70.0 239.0 L67.7 237.0 L65.5 235.0 L63.1 233.1 L60.8 231.1 L58.5 229.1 L56.2 227.2 L64.6 224.4 L40.9 222.5 L48.8 245.0 L49.3 236.1 L51.8 237.8 L54.2 239.6 L56.6 241.3 L59.0 243.1 L61.4 244.8 L63.7 246.6 L66.0 248.4 L68.3 250.2 L70.6 252.1 L72.8 253.9 L75.0 255.8 L77.2 257.7 L79.4 259.6 L81.5 261.5 L83.6 263.4 L85.6 265.4 L87.6 267.4 L89.6 269.4 L91.5 271.4 L93.4 273.5 L95.3 275.6 L97.1 277.7 L98.9 279.9 L100.7 282.1 L102.4 284.3 L104.0 286.5 L105.6 288.8 L107.2 291.1 L108.7 293.4 L110.2 295.8 L111.7 298.2 L113.1 300.6 L114.5 303.1 L115.8 305.5 L117.1 308.1 L118.4 310.6 L119.6 313.2 L120.8 315.8 L121.9 318.4 L123.0 321.0 L124.1 323.7 L125.1 326.4 L126.1 329.2 L127.1 331.9 L128.1 334.7 L129.0 337.5 L129.9 340.3 L130.7 343.1 L131.6 346.0 L132.4 348.8 L133.2 351.7 L133.9 354.6 L134.7 357.5 L135.4 360.4 L136.2 363.4 L136.9 366.3 L137.6 369.2 L138.3 372.2 L138.9 375.1 L139.6 378.1 Z" fill="#ffffff" style={reducedMotion ? undefined : { animation: 'gn-tip 4s ease-in-out infinite' }} />
        </g>

        <g
          style={{
            opacity: 1,
            transform: 'translate(-78px, 150px) scale(1)',
            transformOrigin: '100px 31px',
            animation: reducedMotion ? 'none' : 'gn-tip 4s ease-in-out infinite',
            transition: `transform 560ms ${SPRING} 150ms, opacity 260ms ease 150ms`,
          }}
        >
          <rect x="0" y="0" width="200" height="62" rx="16" fill="#ffffff" filter="url(#gn-card-shadow)" />
          <circle cx="32" cy="31" r="15" fill="#22c55e" />
          <path d="M25.5 31.5l4.5 4.5 8.5-9" fill="none" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"
            style={{ strokeDasharray: 22, strokeDashoffset: 0, transition: 'stroke-dashoffset 420ms ease-out 450ms' }} />
          <text x="58" y="27" fontSize="14" fontWeight="700" fill={INK} fontFamily="Inter, system-ui, sans-serif">Lead booked</text>
          <text x="58" y="45" fontSize="12" fontWeight="600" fill="#16a34a" fontFamily="Inter, system-ui, sans-serif">AI replied in 1.2s</text>
        </g>

        <g filter="url(#gn-arrow-shadow)" style={{ opacity: 1, transition: 'opacity 300ms ease' }}>
          <path d="M186.7 232.2 L184.8 229.3 L183.0 226.4 L181.2 223.5 L179.4 220.7 L177.6 217.8 L175.8 214.9 L174.0 212.0 L172.2 209.1 L170.4 206.2 L168.7 203.3 L166.9 200.4 L165.2 197.5 L163.5 194.5 L161.9 191.6 L160.2 188.7 L158.6 185.7 L157.1 182.8 L155.5 179.8 L154.0 176.8 L152.5 173.8 L151.1 170.8 L149.7 167.8 L148.3 164.8 L147.0 161.7 L145.7 158.7 L144.4 155.6 L143.2 152.5 L142.1 149.4 L140.9 146.3 L139.9 143.1 L138.8 140.0 L137.8 136.8 L136.9 133.7 L136.0 130.5 L135.1 127.3 L134.3 124.1 L133.6 120.8 L132.9 117.6 L132.2 114.3 L131.5 111.0 L130.9 107.7 L130.4 104.4 L129.9 101.1 L129.4 97.8 L129.0 94.5 L128.6 91.1 L128.2 87.8 L127.9 84.4 L127.6 81.0 L127.3 77.6 L127.1 74.3 L126.9 70.9 L126.7 67.5 L126.6 64.0 L126.4 60.6 L126.3 57.2 L126.2 53.8 L126.2 50.4 L126.1 47.0 L126.0 43.5 L118.5 48.4 L131.9 28.6 L144.5 48.9 L137.2 43.7 L137.1 47.1 L136.9 50.5 L136.8 53.9 L136.6 57.2 L136.5 60.6 L136.4 63.9 L136.4 67.3 L136.3 70.6 L136.3 74.0 L136.3 77.3 L136.4 80.6 L136.5 83.9 L136.6 87.2 L136.7 90.5 L136.9 93.7 L137.1 97.0 L137.4 100.3 L137.7 103.5 L138.0 106.7 L138.4 110.0 L138.8 113.2 L139.3 116.4 L139.8 119.6 L140.4 122.8 L141.0 125.9 L141.6 129.1 L142.3 132.3 L143.0 135.4 L143.8 138.6 L144.7 141.7 L145.5 144.8 L146.5 147.9 L147.4 151.0 L148.5 154.1 L149.5 157.2 L150.6 160.2 L151.8 163.3 L153.0 166.4 L154.2 169.4 L155.5 172.4 L156.8 175.5 L158.2 178.5 L159.6 181.5 L161.0 184.5 L162.5 187.5 L164.0 190.5 L165.5 193.5 L167.0 196.5 L168.6 199.4 L170.2 202.4 L171.9 205.4 L173.5 208.3 L175.2 211.3 L176.9 214.2 L178.6 217.1 L180.3 220.1 L182.1 223.0 L183.8 225.9 L185.6 228.9 L187.3 231.8 Z" fill="#ffffff" style={reducedMotion ? undefined : { animation: 'gn-tip 4s ease-in-out 1.2s infinite both' }} />
        </g>

        <g
          style={{
            opacity: 1,
            transform: 'translate(-86px, -41px) scale(1)',
            transformOrigin: '130px 31px',
            animation: reducedMotion ? 'none' : 'gn-tip 4s ease-in-out 1.2s infinite both',
            transition: `transform 560ms ${SPRING} 150ms, opacity 260ms ease 150ms`,
          }}
        >
          <rect x="0" y="0" width="262" height="62" rx="16" fill="#ffffff" filter="url(#gn-card-shadow)" />
          {/* Calendar icon */}
          <rect x="15" y="13" width="34" height="36" rx="7" fill="#ffffff" stroke="#dadce0" strokeWidth="1.5" />
          <path d="M15 20a7 7 0 0 1 7-7h20a7 7 0 0 1 7 7v4H15z" fill="#1a73e8" />
          <text x="32" y="43" textAnchor="middle" fontSize="14" fontWeight="700" fill="#1a73e8" fontFamily="Inter, system-ui, sans-serif">17</text>
          <text x="62" y="27" fontSize="14" fontWeight="700" fill={INK} fontFamily="Inter, system-ui, sans-serif">Added to Google Calendar</text>
          <text x="62" y="45" fontSize="12" fontWeight="600" fill="#64748b" fontFamily="Inter, system-ui, sans-serif">Priya · Today, 5:30 PM</text>
        </g>

        {/* Chat window */}
        <g transform="translate(154, 240)">
          <rect x="0" y="0" width="390" height="350" rx="16" fill="#ffffff" filter="url(#gn-soft)" />
          <path d="M0 16C0 7 7 0 16 0h358c9 0 16 7 16 16v40H0V16z" fill="#f6f6f6" />
          <line x1="0" y1="56" x2="390" y2="56" stroke="#e3e3e3" strokeWidth="1" />
          <rect x="0.5" y="0.5" width="389" height="349" rx="15.5" fill="none" stroke="#000" strokeOpacity="0.08" />
          <circle cx="28" cy="29" r="6.5" fill="#ff5f57" stroke="#e0443e" strokeWidth="1" />
          <circle cx="50" cy="29" r="6.5" fill="#febc2e" stroke="#dea123" strokeWidth="1" />
          <circle cx="72" cy="29" r="6.5" fill="#28c840" stroke="#1aab29" strokeWidth="1" />
          <text x="94" y="33" fontSize="12" fontWeight="600" fill="#4b4f52" fontFamily="Inter, system-ui, sans-serif">WhatsApp · Live AI</text>
          <foreignObject x="0" y="57" width="360" height="263">
            <LiveChat onToast={onToast} onTyping={onTyping} reduced={reducedMotion} />
          </foreignObject>
        </g>

        <Robot eye={eye} talking={typing === 'ai'} happy={toast} />
      </svg>
    </div>
  );
}
