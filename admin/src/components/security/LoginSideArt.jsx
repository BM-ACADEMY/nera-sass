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
          <g className="gn-arr" style={reducedMotion ? undefined : { animation: 'gn-tip 4s ease-in-out infinite' }}><path d="M150.0 374.0 L148.4 374.1 L146.8 374.2 L145.2 374.3 L143.7 374.3" fill="none" stroke="#ffffff" strokeWidth="1.44" strokeLinecap="round" strokeLinejoin="round" /><path d="M143.7 374.3 L142.2 374.2 L140.7 374.2 L139.2 374.0 L137.8 373.9" fill="none" stroke="#ffffff" strokeWidth="1.53" strokeLinecap="round" strokeLinejoin="round" /><path d="M137.8 373.9 L136.4 373.6 L135.1 373.4 L133.7 373.1 L132.4 372.8" fill="none" stroke="#ffffff" strokeWidth="1.64" strokeLinecap="round" strokeLinejoin="round" /><path d="M132.4 372.8 L131.1 372.4 L129.9 372.0 L128.6 371.5 L127.4 371.0 L126.2 370.5" fill="none" stroke="#ffffff" strokeWidth="1.77" strokeLinecap="round" strokeLinejoin="round" /><path d="M126.2 370.5 L125.0 369.9 L123.8 369.3 L122.6 368.7 L121.4 368.0" fill="none" stroke="#ffffff" strokeWidth="1.89" strokeLinecap="round" strokeLinejoin="round" /><path d="M121.4 368.0 L120.3 367.3 L119.2 366.6 L118.0 365.9 L116.9 365.1" fill="none" stroke="#ffffff" strokeWidth="2.03" strokeLinecap="round" strokeLinejoin="round" /><path d="M116.9 365.1 L115.8 364.2 L114.7 363.4 L113.5 362.5 L112.4 361.6 L111.3 360.7" fill="none" stroke="#ffffff" strokeWidth="2.17" strokeLinecap="round" strokeLinejoin="round" /><path d="M111.3 360.7 L110.2 359.7 L109.1 358.7 L108.0 357.7 L106.9 356.7" fill="none" stroke="#ffffff" strokeWidth="2.31" strokeLinecap="round" strokeLinejoin="round" /><path d="M106.9 356.7 L105.7 355.6 L104.6 354.5 L103.5 353.4 L102.3 352.3" fill="none" stroke="#ffffff" strokeWidth="2.46" strokeLinecap="round" strokeLinejoin="round" /><path d="M102.3 352.3 L101.2 351.2 L100.0 350.0 L97.8 348.0 L95.5 346.2 L93.0 344.6" fill="none" stroke="#ffffff" strokeWidth="2.61" strokeLinecap="round" strokeLinejoin="round" /><path d="M93.0 344.6 L90.4 343.2 L87.7 342.0 L84.9 341.1 L82.1 340.4" fill="none" stroke="#ffffff" strokeWidth="2.77" strokeLinecap="round" strokeLinejoin="round" /><path d="M82.1 340.4 L79.3 340.0 L76.5 339.9 L73.7 340.0 L71.0 340.3" fill="none" stroke="#ffffff" strokeWidth="2.92" strokeLinecap="round" strokeLinejoin="round" /><path d="M71.0 340.3 L68.4 340.9 L65.9 341.7 L63.6 342.7 L61.4 343.9 L59.4 345.3" fill="none" stroke="#ffffff" strokeWidth="3.09" strokeLinecap="round" strokeLinejoin="round" /><path d="M59.4 345.3 L57.5 346.8 L55.9 348.5 L54.5 350.3 L53.4 352.2" fill="none" stroke="#ffffff" strokeWidth="3.25" strokeLinecap="round" strokeLinejoin="round" /><path d="M53.4 352.2 L52.5 354.1 L51.8 356.1 L51.4 358.1 L51.3 360.1" fill="none" stroke="#ffffff" strokeWidth="3.41" strokeLinecap="round" strokeLinejoin="round" /><path d="M51.3 360.1 L51.4 362.1 L51.7 363.9 L52.3 365.7 L53.1 367.4 L54.1 368.9" fill="none" stroke="#ffffff" strokeWidth="3.58" strokeLinecap="round" strokeLinejoin="round" /><path d="M54.1 368.9 L55.3 370.3 L56.7 371.5 L58.2 372.5 L59.9 373.3" fill="none" stroke="#ffffff" strokeWidth="3.75" strokeLinecap="round" strokeLinejoin="round" /><path d="M59.9 373.3 L61.7 373.9 L63.6 374.2 L65.5 374.3 L67.5 374.2" fill="none" stroke="#ffffff" strokeWidth="3.92" strokeLinecap="round" strokeLinejoin="round" /><path d="M67.5 374.2 L69.5 373.8 L71.5 373.1 L73.4 372.2 L75.3 371.1 L77.1 369.7" fill="none" stroke="#ffffff" strokeWidth="4.10" strokeLinecap="round" strokeLinejoin="round" /><path d="M77.1 369.7 L78.8 368.1 L80.3 366.2 L81.7 364.2 L82.9 362.0" fill="none" stroke="#ffffff" strokeWidth="4.27" strokeLinecap="round" strokeLinejoin="round" /><path d="M82.9 362.0 L83.9 359.7 L84.7 357.2 L85.3 354.6 L85.6 351.9" fill="none" stroke="#ffffff" strokeWidth="4.45" strokeLinecap="round" strokeLinejoin="round" /><path d="M85.6 351.9 L85.7 349.1 L85.6 346.3 L85.2 343.5 L84.5 340.7 L83.6 337.9" fill="none" stroke="#ffffff" strokeWidth="4.63" strokeLinecap="round" strokeLinejoin="round" /><path d="M83.6 337.9 L82.4 335.3 L81.1 332.6 L79.4 330.2 L77.6 327.8" fill="none" stroke="#ffffff" strokeWidth="4.81" strokeLinecap="round" strokeLinejoin="round" /><path d="M77.6 327.8 L75.6 325.6 L73.5 323.5 L71.5 321.3 L69.7 319.2" fill="none" stroke="#ffffff" strokeWidth="4.99" strokeLinecap="round" strokeLinejoin="round" /><path d="M69.7 319.2 L67.9 317.2 L66.3 315.1 L64.8 313.1 L63.4 311.1 L62.0 309.1" fill="none" stroke="#ffffff" strokeWidth="5.18" strokeLinecap="round" strokeLinejoin="round" /><path d="M62.0 309.1 L60.8 307.1 L59.7 305.2 L58.6 303.2 L57.7 301.3" fill="none" stroke="#ffffff" strokeWidth="5.37" strokeLinecap="round" strokeLinejoin="round" /><path d="M57.7 301.3 L56.8 299.4 L55.9 297.5 L55.2 295.6 L54.5 293.6" fill="none" stroke="#ffffff" strokeWidth="5.55" strokeLinecap="round" strokeLinejoin="round" /><path d="M54.5 293.6 L53.9 291.7 L53.3 289.8 L52.8 287.9 L52.3 286.0 L51.9 284.1" fill="none" stroke="#ffffff" strokeWidth="5.74" strokeLinecap="round" strokeLinejoin="round" /><path d="M51.9 284.1 L51.5 282.2 L51.2 280.2 L50.9 278.3 L50.6 276.3" fill="none" stroke="#ffffff" strokeWidth="5.93" strokeLinecap="round" strokeLinejoin="round" /><path d="M50.6 276.3 L50.3 274.4 L50.1 272.4 L49.9 270.4 L49.6 268.3" fill="none" stroke="#ffffff" strokeWidth="6.12" strokeLinecap="round" strokeLinejoin="round" /><path d="M49.6 268.3 L49.4 266.3 L49.2 264.2 L49.0 262.1 L48.8 260.0 L48.5 257.8" fill="none" stroke="#ffffff" strokeWidth="6.32" strokeLinecap="round" strokeLinejoin="round" /><path d="M48.5 257.8 L48.3 255.7 L48.0 253.4 L47.8 251.2 L47.4 248.9" fill="none" stroke="#ffffff" strokeWidth="6.51" strokeLinecap="round" strokeLinejoin="round" /><path d="M47.4 248.9 L47.1 246.6 L46.7 244.2 L46.3 241.8 L45.8 239.4" fill="none" stroke="#ffffff" strokeWidth="6.70" strokeLinecap="round" strokeLinejoin="round" /><path d="M45.8 239.4 L45.3 236.9 L44.7 234.3 L44.1 231.7 L43.4 229.1 L42.7 226.4" fill="none" stroke="#ffffff" strokeWidth="6.90" strokeLinecap="round" strokeLinejoin="round" /><path d="M53.4 227.2 L39.4 216.1 L34.4 233.3 Q42.7 226.4 53.4 227.2 Z" fill="#ffffff" stroke="#ffffff" strokeWidth="1.5" strokeLinejoin="round" /></g>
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
          <g className="gn-arr" style={reducedMotion ? undefined : { animation: 'gn-tip 4s ease-in-out 1.2s infinite both' }}><path d="M192.0 236.0 L190.0 234.7 L188.1 233.4 L186.3 232.0 L184.7 230.6" fill="none" stroke="#ffffff" strokeWidth="1.44" strokeLinecap="round" strokeLinejoin="round" /><path d="M184.7 230.6 L183.2 229.2 L181.8 227.7 L180.5 226.2 L179.3 224.6" fill="none" stroke="#ffffff" strokeWidth="1.53" strokeLinecap="round" strokeLinejoin="round" /><path d="M179.3 224.6 L178.3 223.0 L177.3 221.3 L176.4 219.6 L175.6 217.9" fill="none" stroke="#ffffff" strokeWidth="1.64" strokeLinecap="round" strokeLinejoin="round" /><path d="M175.6 217.9 L174.9 216.1 L174.2 214.3 L173.7 212.5 L173.2 210.6 L172.7 208.7" fill="none" stroke="#ffffff" strokeWidth="1.77" strokeLinecap="round" strokeLinejoin="round" /><path d="M172.7 208.7 L172.4 206.8 L172.1 204.8 L171.8 202.8 L171.6 200.8" fill="none" stroke="#ffffff" strokeWidth="1.89" strokeLinecap="round" strokeLinejoin="round" /><path d="M171.6 200.8 L171.4 198.8 L171.2 196.7 L171.1 194.6 L171.0 192.5" fill="none" stroke="#ffffff" strokeWidth="2.03" strokeLinecap="round" strokeLinejoin="round" /><path d="M171.0 192.5 L171.0 190.3 L170.9 188.1 L170.9 185.9 L170.9 183.7 L170.9 181.5" fill="none" stroke="#ffffff" strokeWidth="2.17" strokeLinecap="round" strokeLinejoin="round" /><path d="M170.9 181.5 L170.9 179.2 L170.9 176.9 L170.8 174.6 L170.8 172.3" fill="none" stroke="#ffffff" strokeWidth="2.31" strokeLinecap="round" strokeLinejoin="round" /><path d="M170.8 172.3 L170.7 169.9 L170.6 167.6 L170.5 165.2 L170.4 162.8" fill="none" stroke="#ffffff" strokeWidth="2.46" strokeLinecap="round" strokeLinejoin="round" /><path d="M170.4 162.8 L170.2 160.4 L170.0 158.0 L169.6 155.0 L168.9 152.1" fill="none" stroke="#ffffff" strokeWidth="2.61" strokeLinecap="round" strokeLinejoin="round" /><path d="M168.9 152.1 L168.0 149.3 L166.9 146.6 L165.5 144.0 L163.9 141.6 L162.2 139.3" fill="none" stroke="#ffffff" strokeWidth="2.77" strokeLinecap="round" strokeLinejoin="round" /><path d="M162.2 139.3 L160.3 137.2 L158.2 135.3 L156.0 133.6 L153.7 132.2" fill="none" stroke="#ffffff" strokeWidth="2.92" strokeLinecap="round" strokeLinejoin="round" /><path d="M153.7 132.2 L151.3 130.9 L148.9 130.0 L146.4 129.3 L144.0 128.8" fill="none" stroke="#ffffff" strokeWidth="3.09" strokeLinecap="round" strokeLinejoin="round" /><path d="M144.0 128.8 L141.5 128.6 L139.1 128.7 L136.8 128.9 L134.6 129.4 L132.5 130.2" fill="none" stroke="#ffffff" strokeWidth="3.25" strokeLinecap="round" strokeLinejoin="round" /><path d="M132.5 130.2 L130.6 131.1 L128.8 132.2 L127.3 133.5 L125.9 135.0" fill="none" stroke="#ffffff" strokeWidth="3.41" strokeLinecap="round" strokeLinejoin="round" /><path d="M125.9 135.0 L124.7 136.5 L123.8 138.2 L123.1 139.9 L122.7 141.7" fill="none" stroke="#ffffff" strokeWidth="3.58" strokeLinecap="round" strokeLinejoin="round" /><path d="M122.7 141.7 L122.5 143.6 L122.5 145.4 L122.8 147.2 L123.4 149.0 L124.2 150.7" fill="none" stroke="#ffffff" strokeWidth="3.75" strokeLinecap="round" strokeLinejoin="round" /><path d="M124.2 150.7 L125.2 152.2 L126.4 153.7 L127.9 155.0 L129.5 156.1" fill="none" stroke="#ffffff" strokeWidth="3.92" strokeLinecap="round" strokeLinejoin="round" /><path d="M129.5 156.1 L131.3 157.1 L133.3 157.8 L135.4 158.4 L137.6 158.7" fill="none" stroke="#ffffff" strokeWidth="4.10" strokeLinecap="round" strokeLinejoin="round" /><path d="M137.6 158.7 L139.8 158.7 L142.1 158.5 L144.5 158.1 L146.8 157.4" fill="none" stroke="#ffffff" strokeWidth="4.27" strokeLinecap="round" strokeLinejoin="round" /><path d="M146.8 157.4 L149.2 156.5 L151.4 155.3 L153.6 153.9 L155.7 152.2 L157.7 150.4" fill="none" stroke="#ffffff" strokeWidth="4.45" strokeLinecap="round" strokeLinejoin="round" /><path d="M157.7 150.4 L159.5 148.3 L161.2 146.0 L162.6 143.6 L163.9 141.0" fill="none" stroke="#ffffff" strokeWidth="4.63" strokeLinecap="round" strokeLinejoin="round" /><path d="M163.9 141.0 L164.9 138.3 L165.7 135.5 L166.3 132.6 L166.7 129.6" fill="none" stroke="#ffffff" strokeWidth="4.81" strokeLinecap="round" strokeLinejoin="round" /><path d="M166.7 129.6 L166.7 126.6 L166.6 123.7 L166.2 120.9 L165.9 118.3 L165.4 115.7" fill="none" stroke="#ffffff" strokeWidth="4.99" strokeLinecap="round" strokeLinejoin="round" /><path d="M165.4 115.7 L164.8 113.3 L164.2 110.9 L163.6 108.6 L162.8 106.4" fill="none" stroke="#ffffff" strokeWidth="5.18" strokeLinecap="round" strokeLinejoin="round" /><path d="M162.8 106.4 L162.0 104.2 L161.2 102.1 L160.3 100.1 L159.4 98.1" fill="none" stroke="#ffffff" strokeWidth="5.37" strokeLinecap="round" strokeLinejoin="round" /><path d="M159.4 98.1 L158.4 96.2 L157.4 94.3 L156.4 92.5 L155.3 90.8" fill="none" stroke="#ffffff" strokeWidth="5.55" strokeLinecap="round" strokeLinejoin="round" /><path d="M155.3 90.8 L154.2 89.0 L153.1 87.3 L152.0 85.7 L150.9 84.0 L149.8 82.4" fill="none" stroke="#ffffff" strokeWidth="5.74" strokeLinecap="round" strokeLinejoin="round" /><path d="M149.8 82.4 L148.6 80.8 L147.5 79.2 L146.4 77.7 L145.2 76.1" fill="none" stroke="#ffffff" strokeWidth="5.93" strokeLinecap="round" strokeLinejoin="round" /><path d="M145.2 76.1 L144.1 74.6 L143.0 73.0 L141.9 71.5 L140.9 69.9" fill="none" stroke="#ffffff" strokeWidth="6.12" strokeLinecap="round" strokeLinejoin="round" /><path d="M140.9 69.9 L139.9 68.4 L138.9 66.8 L137.9 65.2 L137.0 63.5 L136.1 61.9" fill="none" stroke="#ffffff" strokeWidth="6.32" strokeLinecap="round" strokeLinejoin="round" /><path d="M136.1 61.9 L135.3 60.2 L134.6 58.5 L133.8 56.7 L133.2 54.9" fill="none" stroke="#ffffff" strokeWidth="6.51" strokeLinecap="round" strokeLinejoin="round" /><path d="M133.2 54.9 L132.6 53.1 L132.1 51.2 L131.6 49.3 L131.3 47.3" fill="none" stroke="#ffffff" strokeWidth="6.70" strokeLinecap="round" strokeLinejoin="round" /><path d="M131.3 47.3 L131.0 45.2 L130.8 43.1 L130.6 40.9 L130.6 38.6 L130.7 36.2" fill="none" stroke="#ffffff" strokeWidth="6.90" strokeLinecap="round" strokeLinejoin="round" /><path d="M140.1 41.5 L132.3 24.0 L120.3 38.9 Q130.7 36.2 140.1 41.5 Z" fill="#ffffff" stroke="#ffffff" strokeWidth="1.5" strokeLinejoin="round" /></g>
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
