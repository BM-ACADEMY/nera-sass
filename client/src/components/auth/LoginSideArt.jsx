import { useCallback, useEffect, useRef, useState } from 'react';
import logoMark from '../../assets/gn-logo-mark.png';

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
      <div className="mx-2 mt-2 flex items-center gap-2.5 rounded-xl bg-white px-3 py-2 shadow-[0_2px_8px_-4px_rgba(13,27,20,0.25)]">
        <img src={logoMark} alt="" className="h-6 w-auto" />
        <div className="flex-1 leading-tight">
          <div className="text-[13px] font-bold text-[#0d1b14]">Getnera AI</div>
          <div key={typing || 'idle'} className="flex h-[14px] items-center gap-1 text-[10.5px] font-medium text-slate-500" style={{ animation: `gn-pop-l 300ms ${EASE_OUT} both` }}>
            <span className="h-1.5 w-1.5 rounded-full bg-[#25d366]" />
            {typing === 'them' ? 'Priya is typing…' : typing === 'ai' ? 'typing…' : 'Online'}
          </div>
        </div>
        <svg viewBox="0 0 4 16" className="h-3.5 w-1 text-slate-500" aria-hidden="true"><circle cx="2" cy="2" r="1.6" fill="currentColor" /><circle cx="2" cy="8" r="1.6" fill="currentColor" /><circle cx="2" cy="14" r="1.6" fill="currentColor" /></svg>
      </div>

      {/* Messages: newest at the bottom; each new row grows, so older ones glide up */}
      <div
        key={round}
        className="relative flex flex-1 flex-col justify-end overflow-hidden px-3 pt-2"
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
      <div className="flex items-center gap-2 px-2.5 pb-2.5 pt-1">
        <div className="flex h-8 flex-1 items-center gap-2 rounded-full border border-black/5 bg-white px-3 text-[11.5px] text-[#8696a0] shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="#8696a0" strokeWidth="1.8" strokeLinecap="round"><circle cx="12" cy="12" r="9" /><path d="M8.5 14.5c1.8 2 5.2 2 7 0" /><circle cx="9" cy="10" r=".6" fill="#8696a0" /><circle cx="15" cy="10" r=".6" fill="#8696a0" /></svg>
          Message...
        </div>
        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#25b463] shadow-[0_6px_14px_-6px_rgba(37,180,99,0.9)]">
          <svg viewBox="0 0 24 24" className="ml-0.5 h-4 w-4"><path d="M4 12l15-7-5 15-2.5-6z" fill="#fff" /></svg>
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
        <circle cx={cx} cy={cy} r="6.5" fill="#14532d" />
        <circle cx={cx + 3.2} cy={cy - 4} r="4" fill="#fff" />
        <circle cx={cx - 3} cy={cy + 3.6} r="1.5" fill="#fff" opacity="0.85" />
      </g>
    </g>
  );
}

function Robot({ eye, talking, happy }) {
  const look = { x: eye.x * 0.55, y: eye.y * 0.55 };
  return (
    <g transform="translate(12, 22)">
      {/* Idle float for the head only; paws stay on the card */}
      <g style={{ animation: 'gn-float 3.4s ease-in-out infinite' }}>
        <g style={{ transformOrigin: '92px 120px', transform: `rotate(${eye.tilt}deg)`, transition: 'transform 220ms ease-out' }}>
          {/* Antenna with a breathing glow */}
          <path d="M92 50 C92 40 92 34 92 26" stroke={INK} strokeWidth="5" strokeLinecap="round" fill="none" />
          <circle cx="92" cy="17" r="13" fill="#3ddc84" style={{ transformOrigin: '92px 17px', animation: 'gn-glow 2.2s ease-in-out infinite' }} />
          <circle cx="92" cy="17" r="11" fill="url(#gn-ear)" stroke={INK} strokeWidth="3.5" />
          <ellipse cx="88" cy="12.5" rx="3.6" ry="2.6" fill="#fff" opacity="0.9" />

          {/* Ears */}
          <rect x="8" y="74" width="30" height="56" rx="15" fill="url(#gn-ear)" stroke={INK} strokeWidth="3.5" />
          <rect x="146" y="74" width="30" height="56" rx="15" fill="url(#gn-ear)" stroke={INK} strokeWidth="3.5" />
          <path d="M14 84c2-4 6-5 9-5M152 84c2-4 6-5 9-5" stroke="#fff" strokeOpacity=".7" strokeWidth="3" strokeLinecap="round" fill="none" />
          <rect x="19" y="90" width="8" height="24" rx="4" fill="#0d1b14" opacity={talking ? 1 : 0.55} style={{ transition: 'opacity 200ms' }} />
          <rect x="157" y="90" width="8" height="24" rx="4" fill="#0d1b14" opacity={talking ? 1 : 0.55} style={{ transition: 'opacity 200ms' }} />

          {/* Head */}
          <rect x="18" y="36" width="148" height="128" rx="54" fill="#22c55e" opacity="0.55" filter="url(#gn-blur)" />
          <rect x="28" y="46" width="128" height="108" rx="44" fill="url(#gn-head)" stroke="#34d27a" strokeWidth="5" />
          <rect x="33" y="51" width="118" height="98" rx="39" fill="none" stroke={INK} strokeWidth="2" opacity="0.6" />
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

const FEATURES = [
  { title: 'Auto-Reply', text: '24/7 Customer Support', icon: <path d="M13 2L4 14h7l-1 8 9-12h-7z" fill="#25b463" /> },
  { title: 'Book & Manage', text: 'Appointments', icon: <g fill="none" stroke="#25b463" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M3 10h18M8 3v4M16 3v4M8.5 15l2.5 2.5 4.5-4.5" /></g> },
  { title: 'Capture & Convert', text: 'More Leads', icon: <g fill="#25b463"><rect x="4" y="13" width="4" height="8" rx="1" /><rect x="10" y="9" width="4" height="12" rx="1" /><rect x="16" y="4" width="4" height="17" rx="1" /></g> },
];

/**
 * Right-side art on the login screen: a soft green backdrop, three feature
 * chips, and a Getnera robot over a live WhatsApp chat. The robot's eyes follow
 * the cursor and it talks while the AI replies.
 */
export default function LoginSideArt() {
  const robotRef = useRef(null);
  const [eye, setEye] = useState({ x: 0, y: 0, tilt: 0 });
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
      const el = robotRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      // Eyes sit around (52%, 60%) of the robot drawing
      const cx = rect.left + rect.width * 0.52;
      const cy = rect.top + rect.height * 0.6;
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

  const onToast = useCallback((v) => setToast(v), []);
  const onTyping = useCallback((v) => setTyping(v), []);

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-y-0 right-0 hidden w-[56%] overflow-hidden lg:block">
      <style>{STYLES}{`
        @keyframes gn-chip-in { from { opacity: 0; transform: translateX(-18px) scale(.96); } to { opacity: 1; transform: none; } }
        @keyframes gn-chip-float { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-5px); } }
        @keyframes gn-draw { from { stroke-dashoffset: 260; } to { stroke-dashoffset: 0; } }
        @keyframes gn-lines { 0%,100% { opacity: .5; transform: scale(.92); } 50% { opacity: 1; transform: scale(1.05); } }
        @keyframes gn-win-in { from { opacity: 0; transform: translateY(24px) scale(.97); } to { opacity: 1; transform: none; } }
      `}</style>

      {/* Soft green backdrop: mint glow plus a deep green sweep from the top right */}
      <svg viewBox="0 0 800 900" preserveAspectRatio="xMaxYMid slice" className="absolute inset-0 h-full w-full">
        <defs>
          <radialGradient id="gn-bg-glow" cx="0.55" cy="0.55" r="0.6">
            <stop offset="0" stopColor="#d9f7e5" />
            <stop offset="1" stopColor="#fbfcfb" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="gn-bg-sweep" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#5fd68f" />
            <stop offset="0.6" stopColor="#25b463" />
            <stop offset="1" stopColor="#15803d" />
          </linearGradient>
        </defs>
        <rect width="800" height="900" fill="url(#gn-bg-glow)" />
        <path d="M330,0 C380,120 560,150 600,300 C640,450 560,560 640,700 C690,790 760,840 800,860 L800,0 Z" fill="url(#gn-bg-sweep)" opacity="0.92" />
        <path d="M250,0 C300,140 500,170 540,320 C580,470 500,600 600,760 C650,840 720,880 800,900 L800,860 C760,840 690,790 640,700 C560,560 640,450 600,300 C560,150 380,120 330,0 Z" fill="#bdf0d2" opacity="0.6" />
      </svg>

      <div className="absolute inset-0 flex items-center justify-center pt-8">
        <div className="relative h-[520px] w-[640px] origin-center scale-[0.82] xl:scale-[0.92] 2xl:scale-100">
          {/* Feature chips */}
          <div className="absolute left-0 top-[200px] flex flex-col gap-3.5">
            {FEATURES.map((f, i) => (
              <div key={f.title} style={{ animation: `gn-chip-in 600ms ${SPRING} ${200 + i * 140}ms both` }}>
                <div className="flex w-[228px] items-center gap-3 rounded-2xl border border-white bg-white/85 px-3.5 py-3 shadow-[0_14px_30px_-16px_rgba(13,27,20,0.35)] backdrop-blur" style={{ animation: `gn-chip-float 4s ease-in-out ${i * 0.7}s infinite` }}>
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#e3f8ec]">
                    <svg viewBox="0 0 24 24" className="h-5 w-5">{f.icon}</svg>
                  </div>
                  <div className="leading-tight">
                    <div className="text-[13.5px] font-bold text-[#0d1b14]">{f.title}</div>
                    <div className="mt-0.5 text-[11.5px] text-slate-500">{f.text}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Curved arrow from the chips to the robot */}
          <svg viewBox="0 0 140 70" className="absolute left-[170px] top-[110px] w-[130px]" fill="none">
            <path d="M6 50 C30 6 90 2 118 46" stroke="#15803d" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="260" style={{ animation: 'gn-draw 1.2s ease-out .4s both' }} />
            <path d="M106 42 L119 48 L122 34" stroke="#15803d" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>

          {/* Chat window */}
          <div className="absolute right-0 top-[178px] h-[330px] w-[372px] overflow-hidden rounded-2xl border border-white bg-[#f4f7f5]/95 shadow-[0_30px_60px_-24px_rgba(13,27,20,0.4)] backdrop-blur" style={{ animation: `gn-win-in 700ms ${EASE_OUT} 100ms both` }}>
            <div className="flex items-center gap-2 border-b border-black/5 px-3.5 py-2.5">
              <span className="h-3 w-3 rounded-full bg-[#ff5f57]" />
              <span className="h-3 w-3 rounded-full bg-[#febc2e]" />
              <span className="h-3 w-3 rounded-full bg-[#28c840]" />
              <span className="ml-2 text-[12px] font-semibold text-[#4b4f52]">WhatsApp · Live AI</span>
            </div>
            <div className="h-[calc(100%-41px)]">
              <LiveChat onToast={onToast} onTyping={onTyping} reduced={reducedMotion} />
            </div>
          </div>

          {/* Robot peeking over the window */}
          <svg ref={robotRef} viewBox="0 0 210 200" className="absolute right-[56px] top-[-84px] w-[290px] overflow-visible">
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
              <linearGradient id="gn-hand" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#ffffff" />
                <stop offset="1" stopColor="#dcf1e4" />
              </linearGradient>
              <linearGradient id="gn-ear" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#5fe39a" />
                <stop offset="1" stopColor="#1f9d55" />
              </linearGradient>
              <filter id="gn-blur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="10" /></filter>
            </defs>
            {/* Talk lines */}
            <g style={{ transformOrigin: '190px 40px', animation: 'gn-lines 1.6s ease-in-out infinite', opacity: typing === 'ai' ? 1 : 0.85, transition: 'opacity 300ms' }}>
              <path d="M176 24l9-15M189 38l15-9M187 53l16 1" stroke="#22c55e" strokeWidth="7" strokeLinecap="round" fill="none" />
            </g>
            <Robot eye={eye} talking={typing === 'ai'} happy={toast} />
          </svg>
        </div>
      </div>
    </div>
  );
}
