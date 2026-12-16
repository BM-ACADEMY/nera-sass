import { useCallback, useEffect, useRef, useState } from 'react';

// One looping WhatsApp conversation: who sends, what, and how long they "type" first.
const SCRIPT = [
  { from: 'them', text: 'Hi! Slot available today?', time: '5:02 PM', wait: 900, type: 1300 },
  { from: 'ai', text: 'Yes! 5:30 PM is open today. Shall I book it for you?', time: '5:02 PM', wait: 450, type: 1600 },
  { from: 'them', text: 'Yes, confirm 5:30 PM!', time: '5:03 PM', wait: 1000, type: 1300 },
  { from: 'ai', text: 'Booked ✅ See you at 5:30 PM, Priya.', time: '5:03 PM', wait: 400, type: 1300, toast: true },
];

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
        await later(4200);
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
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-[#d7f5e3] to-[#a7e8c2] text-[12px] font-bold text-[#0d1b14]">P</div>
          <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-[#25d366]" />
        </div>
        <div className="leading-tight">
          <div className="text-[12.5px] font-bold text-[#0d1b14]">Priya · Lead</div>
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

// A cartoon mitten: four fingers up, thumb on the inner side, palm drawn last so
// the finger outlines tuck under it.
function Hand({ side, up, at, rest, delay = 0 }) {
  const t = side === 'left' ? 1 : -1;
  return (
    <g
      style={{
        transform: up ? at : rest,
        opacity: up ? 1 : 0,
        transition: `transform 520ms ${SPRING} ${delay}ms, opacity 180ms ease ${delay}ms`,
      }}
    >
      <g transform="scale(1.12)">
        {/* Thumb on the outer side */}
        <ellipse cx={-17 * t} cy="10" rx="7" ry="10.5" transform={`rotate(${-28 * t} ${-17 * t} 10)`} fill="url(#gn-mitt)" stroke={INK} strokeWidth="3.2" />
        {/* Rounded mitten palm */}
        <path d="M-18 -6 C-18 -22 -9 -27 0 -27 C9 -27 18 -22 18 -6 L18 8 C18 20 10 24 0 24 C-10 24 -18 20 -18 8 Z" fill="url(#gn-mitt)" stroke={INK} strokeWidth="3.2" strokeLinejoin="round" />
        {/* Finger grooves */}
        <path d="M-6 -26 C-6.5 -20 -6.5 -15 -6 -11 M6 -26 C6.5 -20 6.5 -15 6 -11" fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />
        {/* Paw pad */}
        <ellipse cx="0" cy="9" rx="7.5" ry="5.5" fill="#8fd9ad" />
      </g>
    </g>
  );
}

// One eye: dark oval, pupil drift toward the cursor, two catch-lights, own blink.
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

function Robot({ eye, blink, coverEyes, peek, talking, happy }) {
  const look = { x: eye.x * 0.55, y: eye.y * 0.55 };
  const closed = blink || (coverEyes && !peek);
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

          <Eye cx={74} cy={96} look={look} closed={closed} />
          <Eye cx={110} cy={96} look={look} closed={closed} />

          {/* Mouth: smile, big grin when booked, talking while the AI replies, a nervous wave behind the hands */}
          {talking ? (
            <ellipse cx="92" cy="118" rx="6" ry="4.5" fill={INK} style={{ transformBox: 'fill-box', transformOrigin: 'center', animation: 'gn-talk 260ms ease-in-out infinite' }} />
          ) : coverEyes ? (
            <path d="M83 119c3-3 6 3 9 0s6 3 9 0" fill="none" stroke={INK} strokeWidth="3" strokeLinecap="round" />
          ) : happy ? (
            <path d="M82 113c4 9 16 9 20 0z" fill={INK} stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
          ) : (
            <path d="M84 115c4 5 12 5 16 0" fill="none" stroke="#25b463" strokeWidth="4" strokeLinecap="round" />
          )}
        </g>
      </g>

      {/* Paws rest on the card edge */}
      <g style={{ opacity: coverEyes ? 0 : 1, transition: 'opacity 200ms ease' }}>
        {[46, 138].map((x) => (
          <g key={x}>
            <ellipse cx={x} cy="152" rx="19" ry="12" fill="url(#gn-hand)" stroke={INK} strokeWidth="4.5" />
            <path d={`M${x - 6} 146v5M${x + 1} 145v6M${x + 8} 146v5`} stroke={INK} strokeWidth="2.5" strokeLinecap="round" opacity="0.7" />
          </g>
        ))}
      </g>

      {/* On the password field the hands come up and cover the eyes */}
      <Hand side="left" up={coverEyes} at={peek ? 'translate(62px,130px) rotate(-24deg)' : 'translate(73px,100px) rotate(-6deg)'} rest="translate(46px,180px) scale(0.6)" />
      <Hand side="right" up={coverEyes} at="translate(111px,100px) rotate(6deg)" rest="translate(138px,180px) scale(0.6)" delay={50} />
    </g>
  );
}

/**
 * Right-side art on the login screen: a green wave, a live WhatsApp chat and a
 * Getnera robot whose eyes follow the cursor and who covers them while the
 * password is typed.
 */
export default function LoginSideArt({ coverEyes = false, peek = false }) {
  const svgRef = useRef(null);
  const [eye, setEye] = useState({ x: 0, y: 0, tilt: 0 });
  const [blink, setBlink] = useState(false);
  const [toast, setToast] = useState(false);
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

  // Natural blink, now and then a double blink
  useEffect(() => {
    if (reducedMotion) return undefined;
    const timers = [];
    const once = (at) => {
      timers.push(setTimeout(() => setBlink(true), at));
      timers.push(setTimeout(() => setBlink(false), at + 130));
    };
    const interval = setInterval(() => {
      once(0);
      if (Math.random() < 0.3) once(260);
    }, 3800);
    return () => { clearInterval(interval); timers.forEach(clearTimeout); };
  }, [reducedMotion]);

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

      <svg
        ref={svgRef}
        viewBox="0 0 520 560"
        className="absolute bottom-0 right-0 h-auto w-[86%] max-w-[500px] drop-shadow-[0_24px_48px_rgba(13,27,20,0.18)]"
      >
        <defs>
          <linearGradient id="gn-head" x1="0" y1="0" x2="0.4" y2="1">
            <stop offset="0" stopColor="#3f5448" />
            <stop offset="0.55" stopColor="#1e2e26" />
            <stop offset="1" stopColor={INK} />
          </linearGradient>
          <linearGradient id="gn-visor" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="1" stopColor="#e3f5ea" />
          </linearGradient>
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
        <g style={{ transformOrigin: '132px 137px', animation: reducedMotion ? 'none' : 'gn-sparkle 3.2s ease-in-out infinite' }}>
          <path d="M132 108c3 18 11 26 29 29-18 3-26 11-29 29-3-18-11-26-29-29 18-3 26-11 29-29z" fill="#ffffff" />
        </g>
        <g style={{ transformOrigin: '428px 91px', animation: reducedMotion ? 'none' : 'gn-sparkle 3.8s ease-in-out 1.1s infinite' }}>
          <path d="M428 72c2 12 7 17 19 19-12 2-17 7-19 19-2-12-7-17-19-19 12-2 17-7 19-19z" fill={INK} />
        </g>

        {/* "Lead booked" notification */}
        <g
          style={{
            opacity: toast ? 1 : 0,
            transform: toast ? 'translate(54px, 184px) scale(1)' : 'translate(40px, 204px) scale(0.7)',
            transformOrigin: '92px 34px',
            transition: `transform 560ms ${SPRING}, opacity 260ms ease`,
          }}
        >
          <rect x="0" y="0" width="184" height="68" rx="18" fill="#ffffff" stroke={INK} strokeWidth="4.5" />
          <circle cx="32" cy="34" r="14" fill="#d7f5e3" stroke={INK} strokeWidth="3" />
          <path
            d="M26 34.5l4 4 8.5-8.5"
            fill="none"
            stroke={INK}
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{ strokeDasharray: 20, strokeDashoffset: toast ? 0 : 20, transition: 'stroke-dashoffset 400ms ease-out 250ms' }}
          />
          <text x="56" y="30" fontSize="13" fontWeight="700" fill={INK} fontFamily="Inter, system-ui, sans-serif">Lead booked</text>
          <text x="56" y="47" fontSize="11" fontWeight="600" fill="#15803d" fontFamily="Inter, system-ui, sans-serif">AI replied in 1.2s</text>
        </g>

        {/* Chat window */}
        <g transform="translate(154, 240)">
          <rect x="0" y="0" width="390" height="350" rx="28" fill="#ffffff" stroke={INK} strokeWidth="5" />
          <path d="M2.5 28C2.5 14 14 2.5 28 2.5h334c14 0 25.5 11.5 25.5 25.5v28H2.5V28z" fill="#f2fbf6" />
          <line x1="0" y1="56" x2="390" y2="56" stroke={INK} strokeWidth="4" />
          <circle cx="28" cy="29" r="6.5" fill="#ff5f57" stroke="#e0443e" strokeWidth="1" />
          <circle cx="50" cy="29" r="6.5" fill="#febc2e" stroke="#dea123" strokeWidth="1" />
          <circle cx="72" cy="29" r="6.5" fill="#28c840" stroke="#1aab29" strokeWidth="1" />
          <text x="94" y="33" fontSize="12" fontWeight="700" fill={INK} fontFamily="Inter, system-ui, sans-serif">WhatsApp · Live AI</text>
          <foreignObject x="2.5" y="58" width="358" height="262">
            <LiveChat onToast={onToast} onTyping={onTyping} reduced={reducedMotion} />
          </foreignObject>
        </g>

        <Robot eye={eye} blink={blink} coverEyes={coverEyes} peek={peek} talking={typing === 'ai' && !coverEyes} happy={toast} />
      </svg>
    </div>
  );
}
