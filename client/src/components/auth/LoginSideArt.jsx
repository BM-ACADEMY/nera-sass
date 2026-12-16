import { useEffect, useRef, useState } from 'react';

// One looping WhatsApp conversation: who sends, what, and how long they "type" first.
const SCRIPT = [
  { from: 'them', text: 'Hi! Slot available today?', time: '5:02 PM', wait: 900, type: 1200 },
  { from: 'ai', text: 'Yes! 5:30 PM is open today. Shall I book it for you?', time: '5:02 PM', wait: 500, type: 1500 },
  { from: 'them', text: 'Yes, confirm 5:30 PM!', time: '5:03 PM', wait: 900, type: 1300 },
  { from: 'ai', text: 'Booked ✅ See you at 5:30 PM, Priya.', time: '5:03 PM', wait: 400, type: 1300, toast: true },
];

function Ticks({ read }) {
  return (
    <svg viewBox="0 0 16 11" className="ml-1 inline-block h-[10px] w-[15px] align-[-1px]">
      <path d="M1 6l3 3 6-7M6 9l1 0.8 6-7" fill="none" stroke={read ? '#53bdeb' : '#8696a0'} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" style={{ transition: 'stroke 300ms ease' }} />
    </svg>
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
        transition: `transform 460ms cubic-bezier(0.34, 1.35, 0.64, 1) ${delay}ms, opacity 220ms ease ${delay}ms`,
      }}
    >
      <ellipse cx={17 * t} cy="6" rx="7" ry="11" transform={`rotate(${-35 * t} ${17 * t} 6)`} fill="url(#gn-hand)" stroke="#0d1b14" strokeWidth="3.5" />
      {[-15, -5, 5, 15].map((x, i) => (
        <rect key={x} x={x - 5} y={-26 + Math.abs(i - 1.5) * 3} width="10" height="26" rx="5" fill="url(#gn-hand)" stroke="#0d1b14" strokeWidth="3.5" />
      ))}
      <rect x="-21" y="-10" width="42" height="32" rx="15" fill="url(#gn-hand)" stroke="#0d1b14" strokeWidth="3.5" />
      <rect x="-17.5" y="-12" width="35" height="8" fill="url(#gn-hand)" />
    </g>
  );
}

function LiveChat({ onToast, reduced }) {
  const [shown, setShown] = useState(reduced ? SCRIPT.length : 0);
  const [typing, setTyping] = useState(null); // 'them' | 'ai' | null
  const [read, setRead] = useState(reduced ? SCRIPT.length : 0);

  useEffect(() => {
    if (reduced) { onToast(true); return undefined; }
    let alive = true;
    const timers = [];
    const later = (ms, fn) => new Promise((res) => timers.push(setTimeout(() => { if (alive) { fn?.(); res(); } }, ms)));
    (async () => {
      while (alive) {
        setShown(0); setRead(0); setTyping(null); onToast(false);
        for (let i = 0; i < SCRIPT.length && alive; i += 1) {
          const m = SCRIPT[i];
          await later(m.wait);
          setTyping(m.from);
          await later(m.type);
          setTyping(null);
          setShown(i + 1);
          if (m.from === 'them') await later(350, () => setRead(i + 1)); // AI reads it at once
          else later(900, () => setRead(i + 1));
          if (m.toast) later(500, () => onToast(true));
        }
        await later(4200);
      }
    })();
    return () => { alive = false; timers.forEach(clearTimeout); };
  }, [reduced, onToast]);

  return (
    <div className="flex h-full w-full flex-col overflow-hidden rounded-b-[24px]" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      {/* Contact header */}
      <div className="flex items-center gap-2.5 border-b border-black/5 bg-white px-4 py-2">
        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#d7f5e3] text-[12px] font-bold text-[#0d1b14]">P</div>
        <div className="leading-tight">
          <div className="text-[12.5px] font-bold text-[#0d1b14]">Priya · Lead</div>
          <div className="h-[14px] text-[10.5px] font-medium text-[#15803d]">
            {typing === 'them' ? 'typing…' : typing === 'ai' ? 'Getnera AI is replying…' : 'online'}
          </div>
        </div>
      </div>
      {/* Messages: newest at the bottom, older ones scroll up */}
      <div
        className="relative flex flex-1 flex-col justify-end gap-1.5 overflow-hidden px-3 pb-3 pt-2"
        style={{ background: '#efeae2', backgroundImage: 'radial-gradient(rgba(13,27,20,0.05) 1px, transparent 1px)', backgroundSize: '14px 14px' }}
      >
        {SCRIPT.slice(0, shown).map((m, i) => (
          <div key={i} className={`gn-msg flex ${m.from === 'ai' ? 'justify-end' : 'justify-start'}`}>
            <div
              className={`relative max-w-[78%] rounded-lg px-2.5 pb-1 pt-1.5 text-[12px] leading-snug text-[#111b21] shadow-[0_1px_0.5px_rgba(11,20,26,0.13)] ${m.from === 'ai' ? 'rounded-tr-none bg-[#d9fdd3]' : 'rounded-tl-none bg-white'}`}
            >
              {m.from === 'ai' && <div className="mb-0.5 text-[10px] font-bold text-[#15803d]">Getnera AI</div>}
              <span>{m.text}</span>
              <span className="float-right ml-2 mt-1 whitespace-nowrap text-[9.5px] text-[#667781]">
                {m.time}{m.from === 'ai' && <Ticks read={read > i} />}
              </span>
            </div>
          </div>
        ))}
        {typing && (
          <div className={`gn-msg flex ${typing === 'ai' ? 'justify-end' : 'justify-start'}`}>
            <div className={`flex items-center gap-1 rounded-lg px-3 py-2.5 shadow-[0_1px_0.5px_rgba(11,20,26,0.13)] ${typing === 'ai' ? 'rounded-tr-none bg-[#d9fdd3]' : 'rounded-tl-none bg-white'}`}>
              {[0, 160, 320].map((d) => (
                <span key={d} className="h-1.5 w-1.5 rounded-full bg-[#667781]" style={{ animation: `gn-typing-dot 1s infinite ${d}ms` }} />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Editorial right-side organic wave and interactive Getnera AI/WhatsApp mascot
 * for the login screen: eyes track the mouse cursor and the chat animates live.
 */
export default function LoginSideArt({ coverEyes = false, peek = false }) {
  const svgRef = useRef(null);
  const [eye, setEye] = useState({ x: 0, y: 0, tilt: 0 });
  const [blink, setBlink] = useState(false);
  const [toast, setToast] = useState(false);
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
      // Mascot eyes sit around (64.5% x, 33.6% y) of the 520x560 illustration viewBox
      const cx = rect.left + rect.width * 0.645;
      const cy = rect.top + rect.height * 0.336;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      const dist = Math.hypot(dx, dy) || 1;
      const strength = Math.min(1, dist / 260);
      const maxX = 10;
      const maxY = 7;
      setEye({
        x: (dx / dist) * maxX * strength,
        y: (dy / dist) * maxY * strength,
        tilt: Math.max(-2.2, Math.min(2.2, (dx / 450) * 2.2)),
      });
    };

    window.addEventListener('mousemove', onMove, { passive: true });
    return () => window.removeEventListener('mousemove', onMove);
  }, []);

  // Natural periodic blink
  useEffect(() => {
    if (reducedMotion) return undefined;
    let closeTimer;
    const interval = setInterval(() => {
      setBlink(true);
      closeTimer = setTimeout(() => setBlink(false), 140);
    }, 4200);
    return () => {
      clearInterval(interval);
      clearTimeout(closeTimer);
    };
  }, [reducedMotion]);


  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-y-0 right-0 hidden w-[44%] overflow-hidden lg:block xl:w-[46%]"
    >
      <style>{`
        @keyframes gn-typing-dot {
          0%, 60%, 100% { transform: translateY(0); opacity: 0.35; }
          30% { transform: translateY(-3px); opacity: 1; }
        }
        @keyframes gn-msg-in {
          from { opacity: 0; transform: translateY(10px) scale(0.96); }
          to { opacity: 1; transform: none; }
        }
        .gn-msg { animation: gn-msg-in 320ms cubic-bezier(0.22, 1, 0.36, 1) both; transform-origin: bottom; }
        @keyframes gn-sparkle-pulse {
          0%, 100% { transform: scale(1); opacity: 0.92; }
          50% { transform: scale(1.12); opacity: 1; }
        }
      `}</style>

      <svg
        viewBox="0 0 640 900"
        preserveAspectRatio="none"
        className="h-full w-full"
      >
        {/* Soft mint halo behind the scalloped green wave */}
        <path
          d="M250,0 C165,90 190,195 275,245 C140,320 120,460 210,555 C95,645 60,785 110,900 L640,900 L640,0 Z"
          fill="#d7f5e3"
        />
        {/* Primary Getnera green scalloped organic wave */}
        <path
          d="M295,0 C205,82 225,185 315,232 C175,305 155,450 245,548 C130,635 95,780 145,900 L640,900 L640,0 Z"
          fill="#25b463"
        />
      </svg>

      {/* Editorial ink-and-white Getnera workspace mascot & live chat card */}
      <svg
        ref={svgRef}
        viewBox="0 0 520 560"
        className="absolute bottom-0 right-0 h-auto w-[86%] max-w-[500px] drop-shadow-[0_24px_48px_rgba(13,27,20,0.18)]"
      >
        <defs>
          <linearGradient id="gn-head" x1="0" y1="0" x2="0.4" y2="1">
            <stop offset="0" stopColor="#3a4d43" />
            <stop offset="0.55" stopColor="#1c2b23" />
            <stop offset="1" stopColor="#0d1b14" />
          </linearGradient>
          <linearGradient id="gn-visor" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="1" stopColor="#e6f6ec" />
          </linearGradient>
          <linearGradient id="gn-hand" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="1" stopColor="#dff3e7" />
          </linearGradient>
        </defs>

        {/* Floating AI Sparkles */}
        <g
          style={{
            transformOrigin: '132px 137px',
            animation: reducedMotion ? 'none' : 'gn-sparkle-pulse 3.2s ease-in-out infinite',
          }}
        >
          <path
            d="M132 108c3 18 11 26 29 29-18 3-26 11-29 29-3-18-11-26-29-29 18-3 26-11 29-29z"
            fill="#ffffff"
          />
        </g>
        <g
          style={{
            transformOrigin: '428px 91px',
            animation: reducedMotion ? 'none' : 'gn-sparkle-pulse 3.8s ease-in-out 1.1s infinite',
          }}
        >
          <path
            d="M428 72c2 12 7 17 19 19-12 2-17 7-19 19-2-12-7-17-19-19 12-2 17-7 19-19z"
            fill="#0d1b14"
          />
        </g>

        {/* Floating WhatsApp-style confirmed notification bubble */}
        <g
          style={{
            opacity: toast ? 1 : 0,
            transform: toast ? 'translate(54px, 184px) scale(1)' : 'translate(54px, 198px) scale(0.92)',
            transition: 'transform 420ms cubic-bezier(0.22, 1, 0.36, 1), opacity 380ms ease',
          }}
        >
          <rect
            x="0"
            y="0"
            width="184"
            height="68"
            rx="18"
            fill="#ffffff"
            stroke="#0d1b14"
            strokeWidth="4.5"
          />
          <circle cx="32" cy="34" r="14" fill="#d7f5e3" stroke="#0d1b14" strokeWidth="3" />
          <path
            d="M26 34.5l4 4 8.5-8.5"
            fill="none"
            stroke="#0d1b14"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <text x="56" y="30" fontSize="13" fontWeight="700" fill="#0d1b14" fontFamily="Inter, system-ui, sans-serif">
            Lead booked
          </text>
          <text x="56" y="47" fontSize="11" fontWeight="600" fill="#15803d" fontFamily="Inter, system-ui, sans-serif">
            AI replied in 1.2s
          </text>
        </g>

        {/* Sleek workspace window peeking from bottom-right */}
        <g transform="translate(154, 240)">
          <rect
            x="0"
            y="0"
            width="390"
            height="350"
            rx="28"
            fill="#ffffff"
            stroke="#0d1b14"
            strokeWidth="5"
          />
          {/* Window top bar */}
          <path
            d="M2.5 28C2.5 14 14 2.5 28 2.5h334c14 0 25.5 11.5 25.5 25.5v28H2.5V28z"
            fill="#f2fbf6"
          />
          <line x1="0" y1="56" x2="390" y2="56" stroke="#0d1b14" strokeWidth="4" />
          <circle cx="28" cy="29" r="6.5" fill="#ff5f57" stroke="#e0443e" strokeWidth="1" />
          <circle cx="50" cy="29" r="6.5" fill="#febc2e" stroke="#dea123" strokeWidth="1" />
          <circle cx="72" cy="29" r="6.5" fill="#28c840" stroke="#1aab29" strokeWidth="1" />
          <text x="94" y="33" fontSize="12" fontWeight="700" fill="#0d1b14" fontFamily="Inter, system-ui, sans-serif">
            WhatsApp · Live AI
          </text>
          <foreignObject x="2.5" y="58" width="385" height="262">
            <LiveChat onToast={setToast} reduced={reducedMotion} />
          </foreignObject>
        </g>

        {/* Friendly Getnera AI Bot Mascot peeking over the top of the card */}
        <g transform="translate(244, 96)">
          {/* Subtle head tilt following cursor */}
          <g
            style={{
              transformOrigin: '92px 110px',
              transform: `rotate(${eye.tilt}deg)`,
              transition: 'transform 160ms ease-out',
            }}
          >
            {/* Antenna */}
            <line x1="92" y1="22" x2="92" y2="48" stroke="#0d1b14" strokeWidth="5" strokeLinecap="round" />
            <circle cx="92" cy="14" r="12" fill="#3ddc84" stroke="#0d1b14" strokeWidth="4.5" />

            {/* Ear pads */}
            <rect x="16" y="78" width="20" height="42" rx="10" fill="#ffffff" stroke="#0d1b14" strokeWidth="4.5" />
            <rect x="148" y="78" width="20" height="42" rx="10" fill="#ffffff" stroke="#0d1b14" strokeWidth="4.5" />

            {/* Head */}
            <rect
              x="30"
              y="46"
              width="124"
              height="102"
              rx="40"
              fill="url(#gn-head)"
              stroke="#0d1b14"
              strokeWidth="4.5"
            />
            {/* Soft gloss on the head */}
            <path d="M52 58c14-7 40-9 62-6" fill="none" stroke="#ffffff" strokeOpacity="0.28" strokeWidth="5" strokeLinecap="round" />
            {/* Visor */}
            <rect x="46" y="68" width="92" height="52" rx="22" fill="url(#gn-visor)" stroke="#0d1b14" strokeOpacity="0.5" strokeWidth="1.5" />

            {/* Cursor-tracking eyes with natural blink */}
            <g
              style={{
                transformOrigin: '92px 92px',
                transform: blink || (coverEyes && !peek) ? 'scaleY(0.12)' : 'scaleY(1)',
                transition: 'transform 80ms ease-in-out',
              }}
            >
              <g
                style={{
                  transform: `translate(${eye.x}px, ${eye.y}px)`,
                  transition: 'transform 75ms ease-out',
                }}
              >
                <circle cx="74" cy="92" r="9" fill="#0d1b14" />
                <circle cx="110" cy="92" r="9" fill="#0d1b14" />
                {/* Catch-lights drift a little further, so the eyes read as round */}
                <g style={{ transform: `translate(${eye.x * 0.3}px, ${eye.y * 0.3}px)`, transition: 'transform 75ms ease-out' }}>
                  <circle cx="77" cy="89" r="3" fill="#ffffff" />
                  <circle cx="113" cy="89" r="3" fill="#ffffff" />
                </g>
              </g>
            </g>

            {/* Smile */}
            <path
              d="M84 106c4 5 12 5 16 0"
              fill="none"
              stroke="#25b463"
              strokeWidth="4"
              strokeLinecap="round"
            />
          </g>

          {/* Paws rest on the card edge */}
          <g style={{ opacity: coverEyes ? 0 : 1, transition: 'opacity 200ms ease' }}>
            <ellipse cx="46" cy="148" rx="18" ry="12" fill="url(#gn-hand)" stroke="#0d1b14" strokeWidth="4.5" />
            <ellipse cx="138" cy="148" rx="18" ry="12" fill="url(#gn-hand)" stroke="#0d1b14" strokeWidth="4.5" />
          </g>
          {/* On the password field the hands come up and cover the eyes */}
          <Hand side="left" up={coverEyes} at={peek ? 'translate(66px,124px) rotate(-18deg)' : 'translate(72px,100px) rotate(-10deg)'} rest="translate(46px,176px) rotate(0deg) scale(0.6)" />
          <Hand side="right" up={coverEyes} at="translate(112px,100px) rotate(10deg)" rest="translate(138px,176px) rotate(0deg) scale(0.6)" delay={50} />
        </g>
      </svg>
    </div>
  );
}
