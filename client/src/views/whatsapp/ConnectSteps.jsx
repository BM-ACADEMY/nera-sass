import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
/**
 * Small drawings for the Connect WhatsApp guide: each one looks like the
 * screen the customer will see in Meta's window at that step.
 */
const G = '#128c7e';
const L = '#25D366';
const B = '#1877F2';

const Frame = ({ children, className = 'h-28 w-full' }) => (
  <svg viewBox="0 0 160 110" className={className} role="img" aria-hidden="true">
    <rect x="1" y="1" width="158" height="108" rx="10" fill="#f8fafc" stroke="#e2e8f0" />
    {children}
  </svg>
);

/** Step 1: Facebook login window. */
const LoginArt = ({ className }) => (
  <Frame className={className}>
    <rect x="30" y="14" width="100" height="82" rx="8" fill="#fff" stroke="#e2e8f0" />
    <circle cx="80" cy="34" r="10" fill={B} />
    <text x="80" y="38.5" textAnchor="middle" fontSize="13" fontWeight="700" fill="#fff" fontFamily="Arial">f</text>
    <rect x="44" y="52" width="72" height="7" rx="3.5" fill="#e2e8f0" />
    <rect x="44" y="76" width="72" height="12" rx="6" fill={B} />
    <text x="80" y="84.5" textAnchor="middle" fontSize="7" fontWeight="700" fill="#fff" fontFamily="Arial">Continue</text>
  </Frame>
);

/** Step 2: phone number and the code by SMS. */
const PhoneArt = ({ className }) => (
  <Frame className={className}>
    <rect x="22" y="22" width="62" height="11" rx="3" fill="#fff" stroke="#cbd5e1" />
    <text x="27" y="30" fontSize="7" fill="#334155" fontFamily="Arial">+91 98•• ••••</text>
    <rect x="22" y="42" width="62" height="11" rx="3" fill="#fff" stroke={G} />
    <text x="27" y="50" fontSize="7" letterSpacing="2" fill={G} fontWeight="700" fontFamily="Arial">4 8 2 1 9 0</text>
    <rect x="102" y="14" width="40" height="82" rx="8" fill="#0f172a" />
    <rect x="106" y="22" width="32" height="64" rx="3" fill="#fff" />
    <rect x="109" y="30" width="26" height="16" rx="4" fill="#dcfce7" />
    <text x="122" y="37" textAnchor="middle" fontSize="4.5" fill="#166534" fontFamily="Arial">Your code</text>
    <text x="122" y="43" textAnchor="middle" fontSize="5.5" fontWeight="700" fill="#166534" fontFamily="Arial">482190</text>
    <path d="M88 47 l9 -6" stroke={G} strokeWidth="1.5" strokeDasharray="2 2" />
  </Frame>
);

/** Step 3: business portfolio and WhatsApp account. */
const BusinessArt = ({ className }) => (
  <Frame className={className}>
    <rect x="22" y="16" width="116" height="78" rx="8" fill="#fff" stroke="#e2e8f0" />
    <text x="32" y="30" fontSize="6.5" fontWeight="700" fill="#334155" fontFamily="Arial">Business portfolio</text>
    <rect x="32" y="34" width="96" height="12" rx="3" fill="#f1f5f9" stroke="#cbd5e1" />
    <text x="37" y="42" fontSize="6" fill="#475569" fontFamily="Arial">Your Business ▾</text>
    <text x="32" y="58" fontSize="6.5" fontWeight="700" fill="#334155" fontFamily="Arial">WhatsApp account</text>
    <rect x="32" y="62" width="96" height="12" rx="3" fill="#f1f5f9" stroke="#cbd5e1" />
    <circle cx="40" cy="68" r="3.5" fill={L} />
    <text x="47" y="70" fontSize="6" fill="#475569" fontFamily="Arial">Your WhatsApp ▾</text>
  </Frame>
);

/** Step 4: business details form and Finish. */
const DetailsArt = ({ className }) => (
  <Frame className={className}>
    <rect x="22" y="12" width="116" height="86" rx="8" fill="#fff" stroke="#e2e8f0" />
    {[24, 38, 52].map((y) => (
      <g key={y}>
        <rect x="32" y={y} width="30" height="5" rx="2.5" fill="#cbd5e1" />
        <rect x="68" y={y - 2} width="60" height="9" rx="2.5" fill="#f1f5f9" stroke="#e2e8f0" />
      </g>
    ))}
    <rect x="32" y="66" width="10" height="10" rx="2" fill="#fff" stroke="#94a3b8" />
    <path d="M34 71 l2.5 2.5 l4 -5" stroke={G} strokeWidth="1.6" fill="none" />
    <text x="46" y="73.5" fontSize="5.5" fill="#64748b" fontFamily="Arial">I'm not a robot</text>
    <rect x="96" y="80" width="32" height="11" rx="5.5" fill={B} />
    <text x="112" y="87.5" textAnchor="middle" fontSize="6.5" fontWeight="700" fill="#fff" fontFamily="Arial">Finish</text>
  </Frame>
);

/** Step 5: back on Getnera, connected. */
const ConnectedArt = ({ className }) => (
  <Frame className={className}>
    <rect x="18" y="20" width="124" height="70" rx="8" fill="#fff" stroke="#e2e8f0" />
    <rect x="18" y="20" width="124" height="16" rx="8" fill={G} />
    <rect x="18" y="28" width="124" height="8" fill={G} />
    <circle cx="40" cy="44" r="11" fill="#fff" stroke="#e2e8f0" />
    <circle cx="40" cy="44" r="6.5" fill={L} />
    <rect x="58" y="44" width="40" height="6" rx="3" fill="#334155" />
    <rect x="58" y="54" width="28" height="5" rx="2.5" fill="#cbd5e1" />
    <rect x="98" y="66" width="38" height="12" rx="6" fill="#dcfce7" stroke="#86efac" />
    <path d="M104 72 l2.5 2.5 l4 -5" stroke="#166534" strokeWidth="1.5" fill="none" />
    <text x="113" y="74.5" fontSize="6" fontWeight="700" fill="#166534" fontFamily="Arial">Connected</text>
  </Frame>
);

const STEPS = [
  { Art: LoginArt, title: 'Sign in with Facebook', text: 'Use the account that runs your business page, then press Continue.' },
  { Art: PhoneArt, title: 'Add your phone number', text: 'Type the number and the code Meta sends by SMS or call.' },
  { Art: BusinessArt, title: 'Pick your business', text: 'Choose your business and WhatsApp account, or create new ones.' },
  { Art: DetailsArt, title: 'Business details, then Finish', text: 'Name, email, category, website. Adding a payment method can wait.' },
  { Art: ConnectedArt, title: 'Connected', text: 'Stay on this page; it shows Connected a few seconds after Meta closes.' },
];

/** The five steps of Meta's window, each with a drawing of what the customer sees. */
export default function ConnectSteps() {
  return (
    <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      {STEPS.map(({ Art, title, text }, i) => (
        <li key={title} className="flex flex-col overflow-hidden rounded-xl border bg-card">
          <div className="relative px-2 pt-2">
            <Art />
            <span className="absolute left-3 top-3 flex size-6 items-center justify-center rounded-full bg-[#128c7e] text-xs font-bold text-white shadow">{i + 1}</span>
          </div>
          <div className="px-3 pb-3 pt-2">
            <div className="text-sm font-semibold">{title}</div>
            <div className="mt-0.5 text-xs text-muted-foreground">{text}</div>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Pop-up guide: one step per page with a drawing, Back / Next, and Connect on the last page. */
export function ConnectWizard({ open, onOpenChange, onStart, intro, outro }) {
  const pages = [intro, ...STEPS.map((s, i) => ({ ...s, n: i + 1 })), outro];
  const [page, setPage] = useState(0);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) { setWasOpen(open); if (open) setPage(0); }
  const p = pages[page];
  const last = page === pages.length - 1;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <div className="flex min-h-[340px] flex-col items-center gap-3 pt-2 text-center">
          {p.Art ? (
            <div className="relative w-full">
              <p.Art className="h-56 w-full" />
              <span className="absolute left-2 top-2 flex size-7 items-center justify-center rounded-full bg-[#128c7e] text-sm font-bold text-white shadow">{p.n}</span>
            </div>
          ) : p.top}
          <DialogTitle className="text-lg">{p.title}</DialogTitle>
          <DialogDescription asChild><div className="text-sm text-muted-foreground">{p.text}</div></DialogDescription>
          {p.body}
        </div>
        <div className="flex justify-center gap-1.5">
          {pages.map((_, i) => (
            <button key={i} type="button" aria-label={`Page ${i + 1}`} onClick={() => setPage(i)}
              className={`h-2 rounded-full transition-all ${i === page ? 'w-5 bg-[#128c7e]' : 'w-2 bg-slate-300'}`} />
          ))}
        </div>
        <div className="flex gap-2">
          {page > 0 && <Button variant="outline" className="flex-1" onClick={() => setPage(page - 1)}>Back</Button>}
          {last
            ? <Button className="flex-1" onClick={() => { onOpenChange(false); onStart(); }}>Connect WhatsApp</Button>
            : <Button className="flex-1" onClick={() => setPage(page + 1)}>{page === 0 ? 'Show me how' : 'Next'}</Button>}
        </div>
      </DialogContent>
    </Dialog>
  );
}

const Confetti = () => (
  <g>
    {[[18, 20, '#f472b6', 20], [140, 18, '#60a5fa', -30], [30, 86, '#facc15', 45], [132, 84, '#a78bfa', 10], [60, 10, L, -15], [104, 98, '#fb923c', 30], [12, 56, '#60a5fa', 60], [150, 52, '#f472b6', -45]].map(([x, y, c, r]) => (
      <rect key={`${x}-${y}`} x={x} y={y} width="7" height="3" rx="1.5" fill={c} transform={`rotate(${r} ${x} ${y})`} />
    ))}
    {[[44, 24, '#facc15'], [120, 34, L], [24, 70, '#a78bfa'], [142, 70, '#f472b6']].map(([x, y, c]) => <circle key={`${x}${y}`} cx={x} cy={y} r="2.2" fill={c} />)}
  </g>
);

/** Intro picture: a phone with a WhatsApp chat linked to Getnera. */
export const IntroArt = () => (
  <svg viewBox="0 0 160 110" className="h-56 w-full" role="img" aria-hidden="true">
    <Confetti />
    <rect x="34" y="22" width="92" height="64" rx="8" fill="#fff" stroke="#e2e8f0" />
    <rect x="34" y="22" width="92" height="12" rx="8" fill="#f1f5f9" />
    <rect x="42" y="42" width="44" height="10" rx="5" fill="#f1f5f9" />
    <rect x="70" y="56" width="48" height="10" rx="5" fill="#dcfce7" />
    <rect x="42" y="70" width="34" height="10" rx="5" fill="#f1f5f9" />
    <rect x="96" y="40" width="34" height="58" rx="7" fill="#0f172a" />
    <rect x="99" y="46" width="28" height="46" rx="3" fill="#fff" />
    <circle cx="113" cy="62" r="9" fill={L} />
    <path d="M109 62 l3 3 l5 -6" stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round" />
    <circle cx="130" cy="28" r="10" fill={G} />
    <path d="M125.5 28 l3 3 l6 -6.5" stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round" />
  </svg>
);

/** Last page picture: a rocket ready to go. */
export const ReadyArt = () => (
  <svg viewBox="0 0 160 110" className="h-56 w-full" role="img" aria-hidden="true">
    <Confetti />
    <circle cx="80" cy="55" r="34" fill="#f0fdf4" />
    <path d="M80 22 c12 10 16 26 12 44 h-24 c-4 -18 0 -34 12 -44z" fill="#fff" stroke={G} strokeWidth="2" />
    <circle cx="80" cy="44" r="6" fill={B} stroke="#fff" strokeWidth="2" />
    <path d="M68 58 l-9 12 h10z M92 58 l9 12 h-10z" fill={L} />
    <path d="M73 68 q7 18 14 0z" fill="#fb923c" />
    <path d="M76 68 q4 10 8 0z" fill="#facc15" />
  </svg>
);
