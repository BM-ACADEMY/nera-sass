import { useEffect, useRef, useState } from 'react';

const CHAT_FRAMES = [
  { showMsg1: true, showTyping: true, showMsg2: false, showMsg3: false, showToast: false },
  { showMsg1: true, showTyping: false, showMsg2: true, showMsg3: false, showToast: false },
  { showMsg1: true, showTyping: false, showMsg2: true, showMsg3: true, showToast: true },
  { showMsg1: true, showTyping: false, showMsg2: true, showMsg3: true, showToast: true },
];

/**
 * Editorial right-side organic wave and interactive Getnera AI/WhatsApp mascot
 * for the login screen: eyes track the mouse cursor and the chat animates live.
 */
export default function LoginSideArt() {
  const svgRef = useRef(null);
  const [eye, setEye] = useState({ x: 0, y: 0, tilt: 0 });
  const [blink, setBlink] = useState(false);
  const [frame, setFrame] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (mq?.matches) {
      setReducedMotion(true);
      setFrame(2);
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
      const strength = Math.min(1, dist / 220);
      const maxX = 4.6;
      const maxY = 3.4;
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

  // Live WhatsApp / AI chat sequence
  useEffect(() => {
    if (reducedMotion) return undefined;
    const timer = setInterval(() => {
      setFrame((prev) => (prev + 1) % CHAT_FRAMES.length);
    }, 1500);
    return () => clearInterval(timer);
  }, [reducedMotion]);

  const chat = CHAT_FRAMES[frame];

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
            opacity: chat.showToast ? 1 : 0.35,
            transform: chat.showToast ? 'translate(54px, 184px) scale(1)' : 'translate(54px, 194px) scale(0.96)',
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
          <circle cx="28" cy="29" r="6" fill="#0d1b14" />
          <circle cx="50" cy="29" r="6" fill="#25b463" />
          <circle cx="72" cy="29" r="6" fill="#d7f5e3" stroke="#0d1b14" strokeWidth="2.5" />
          <text x="94" y="33" fontSize="12" fontWeight="700" fill="#0d1b14" fontFamily="Inter, system-ui, sans-serif">
            WhatsApp · Live AI
          </text>

          {/* Message 1: Customer incoming message */}
          <g
            style={{
              opacity: chat.showMsg1 ? 1 : 0,
              transform: chat.showMsg1 ? 'translateY(0px)' : 'translateY(8px)',
              transition: 'transform 380ms cubic-bezier(0.22, 1, 0.36, 1), opacity 300ms ease',
            }}
          >
            <rect x="24" y="78" width="212" height="42" rx="14" fill="#f2fbf6" stroke="#0d1b14" strokeWidth="3.2" />
            <text x="40" y="103" fontSize="13" fontWeight="600" fill="#0d1b14" fontFamily="Inter, system-ui, sans-serif">
              Hi! Slot available today?
            </text>
          </g>

          {/* Typing indicator (shown while AI is composing) */}
          <g
            style={{
              opacity: chat.showTyping ? 1 : 0,
              transform: chat.showTyping ? 'translateY(0px)' : 'translateY(6px)',
              transition: 'transform 260ms ease, opacity 220ms ease',
            }}
          >
            <rect x="218" y="134" width="76" height="36" rx="14" fill="#0d1b14" />
            <circle cx="241" cy="152" r="4" fill="#3ddc84" style={{ animation: 'gn-typing-dot 1s infinite 0ms' }} />
            <circle cx="256" cy="152" r="4" fill="#3ddc84" style={{ animation: 'gn-typing-dot 1s infinite 160ms' }} />
            <circle cx="271" cy="152" r="4" fill="#3ddc84" style={{ animation: 'gn-typing-dot 1s infinite 320ms' }} />
          </g>

          {/* Message 2: AI auto-reply */}
          <g
            style={{
              opacity: chat.showMsg2 ? 1 : 0,
              transform: chat.showMsg2 ? 'translateY(0px)' : 'translateY(10px)',
              transition: 'transform 420ms cubic-bezier(0.22, 1, 0.36, 1), opacity 320ms ease',
            }}
          >
            <rect x="74" y="134" width="224" height="54" rx="15" fill="#0d1b14" />
            <text x="92" y="157" fontSize="12.5" fontWeight="600" fill="#ffffff" fontFamily="Inter, system-ui, sans-serif">
              Yes! 5:30 PM is open today.
            </text>
            <text x="92" y="175" fontSize="11.5" fontWeight="600" fill="#3ddc84" fontFamily="Inter, system-ui, sans-serif">
              Shall I book it for you?
            </text>
          </g>

          {/* Message 3: Customer confirmation */}
          <g
            style={{
              opacity: chat.showMsg3 ? 1 : 0,
              transform: chat.showMsg3 ? 'translateY(0px)' : 'translateY(10px)',
              transition: 'transform 420ms cubic-bezier(0.22, 1, 0.36, 1), opacity 320ms ease',
            }}
          >
            <rect x="24" y="202" width="194" height="44" rx="14" fill="#d7f5e3" stroke="#0d1b14" strokeWidth="3.2" />
            <text x="40" y="229" fontSize="13" fontWeight="700" fill="#0d1b14" fontFamily="Inter, system-ui, sans-serif">
              Yes, confirm 5:30 PM!
            </text>
          </g>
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
              fill="#0d1b14"
              stroke="#0d1b14"
              strokeWidth="4.5"
            />
            {/* Visor */}
            <rect x="46" y="68" width="92" height="52" rx="22" fill="#ffffff" />

            {/* Cursor-tracking eyes with natural blink */}
            <g
              style={{
                transformOrigin: '92px 92px',
                transform: blink ? 'scaleY(0.12)' : 'scaleY(1)',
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
                <circle cx="77" cy="89" r="3" fill="#ffffff" />
                <circle cx="110" cy="92" r="9" fill="#0d1b14" />
                <circle cx="113" cy="89" r="3" fill="#ffffff" />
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

          {/* Paws resting on the top edge of the workspace frame */}
          <ellipse cx="46" cy="148" rx="18" ry="12" fill="#ffffff" stroke="#0d1b14" strokeWidth="4.5" />
          <ellipse cx="138" cy="148" rx="18" ry="12" fill="#ffffff" stroke="#0d1b14" strokeWidth="4.5" />
        </g>
      </svg>
    </div>
  );
}
