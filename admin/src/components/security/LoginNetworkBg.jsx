import { useEffect, useState } from 'react';

// Light "users connecting through Getnera" network drawn behind the login form.
// Purely decorative: hidden from screen readers and never catches clicks.

const ARCS = [
  { id: 'a1', d: 'M-30 330 C 20 260 60 225 92 205 C 260 100 520 40 740 150 C 800 180 850 230 900 300' },
  { id: 'a2', d: 'M-30 640 C 20 600 70 575 112 560 C 330 490 600 380 760 440 C 820 462 870 500 920 560' },
  { id: 'a3', d: 'M-20 860 C 200 800 480 720 720 700 C 800 694 860 700 920 720' },
  { id: 'a4', d: 'M92 205 C 70 320 80 450 112 560' },
  { id: 'a5', d: 'M740 150 C 790 250 790 350 760 440' },
  { id: 'a6', d: 'M330 40 C 400 70 450 50 520 30' },
];

const USERS = [
  { x: 92, y: 205, r: 24 },
  { x: 112, y: 560, r: 30 },
  { x: 740, y: 150, r: 26 },
  { x: 760, y: 440, r: 20 },
  { x: 720, y: 700, r: 24 },
  { x: 430, y: 52, r: 16 },
];

const DOTS = [
  [420, 92], [560, 418], [300, 770], [80, 390], [785, 300],
];

function UserNode({ x, y, r }) {
  const s = r / 26;
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle r={r + 10} fill="url(#gn-net-glow)" />
      <circle r={r} fill="#ffffff" stroke="#bbf7d0" strokeWidth="1" />
      <g transform={`scale(${s})`} fill="#4ade80">
        <circle cx="0" cy="-6" r="6.5" />
        <path d="M-12 13 C -12 3 -6 1 0 1 C 6 1 12 3 12 13 Z" />
      </g>
    </g>
  );
}

export default function LoginNetworkBg() {
  const [still, setStill] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setStill(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 w-full overflow-hidden opacity-30 lg:w-[62%]">
      <div className="absolute -left-24 top-10 h-80 w-80 rounded-full bg-[#4ade80]/15 blur-3xl" />
      <div className="absolute -bottom-10 left-20 h-80 w-96 rounded-full bg-[#4ade80]/15 blur-3xl" />

      <svg viewBox="0 0 900 900" preserveAspectRatio="xMidYMid slice" className="h-full w-full">
        <defs>
          <radialGradient id="gn-net-glow">
            <stop offset="0.55" stopColor="#4ade80" stopOpacity="0.45" />
            <stop offset="1" stopColor="#4ade80" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="gn-net-dot">
            <stop offset="0" stopColor="#22c55e" stopOpacity="1" />
            <stop offset="1" stopColor="#22c55e" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="gn-net-line" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#22c55e" stopOpacity="0.15" />
            <stop offset="0.45" stopColor="#22c55e" stopOpacity="0.7" />
            <stop offset="1" stopColor="#22c55e" stopOpacity="0" />
          </linearGradient>
        </defs>

        {ARCS.map((a) => (
          <path key={a.id} id={`gn-net-${a.id}`} d={a.d} fill="none" stroke="url(#gn-net-line)" strokeWidth="1.3" />
        ))}

        {DOTS.map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="7" fill="url(#gn-net-dot)" />
        ))}

        {!still && ARCS.slice(0, 4).map((a, i) => (
          <circle key={`p-${a.id}`} r="3.5" fill="#22c55e">
            <animateMotion dur={`${7 + i * 1.5}s`} begin={`${i * 1.2}s`} repeatCount="indefinite">
              <mpath href={`#gn-net-${a.id}`} />
            </animateMotion>
            <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.15;0.8;1" dur={`${7 + i * 1.5}s`} begin={`${i * 1.2}s`} repeatCount="indefinite" />
          </circle>
        ))}

        {USERS.map((u) => <UserNode key={`${u.x}-${u.y}`} {...u} />)}
      </svg>
    </div>
  );
}
