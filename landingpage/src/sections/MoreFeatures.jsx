import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence, useScroll, useTransform } from 'framer-motion'
import { IconBell, IconBook, IconLink, IconTag, IconLayers, IconTeam } from '../components/Icons'

function useTick(n, ms) {
  const [t, setT] = useState(0)
  useEffect(() => { const id = setInterval(() => setT((x) => (x + 1) % n), ms); return () => clearInterval(id) }, [n, ms])
  return t
}
function useCount(to, run, ms = 1400) {
  const [v, setV] = useState(0)
  useEffect(() => {
    if (!run) { setV(0); return }
    let raf; const t0 = performance.now()
    const f = (now) => { const p = Math.min(1, (now - t0) / ms); setV(Math.round(to * (1 - Math.pow(1 - p, 3)))); if (p < 1) raf = requestAnimationFrame(f) }
    raf = requestAnimationFrame(f); return () => cancelAnimationFrame(raf)
  }, [to, run, ms])
  return v
}
const ease = [0.22, 1, 0.36, 1]
const Win = ({ title, right, children }) => (
  <div className="mw"><div className="mw-top"><span className="mw-dots"><i className="r" /><i className="y" /><i className="g" /></span><b>{title}</b>{right}</div><div className="mw-body">{children}</div></div>
)
const Tick = ({ s }) => (
  <svg className={`mw-tick s${s}`} viewBox="0 0 18 12" width="16" height="11"><path d="M1 6.5l3 3L10 2" /><path d="M7 9.5L14 2" /></svg>
)

/* campaign: real recipient rows, ticks turn sent → delivered → read */
const PEOPLE = [['PS', 'Priya S', '#f97316'], ['RK', 'Ravi K', '#3b82f6'], ['AM', 'Anitha M', '#a855f7'], ['KV', 'Karthik V', '#0d9488'], ['SN', 'Sneha N', '#ec4899'], ['MJ', 'Mohan J', '#eab308']]
function Camp() {
  const t = useTick(16, 550)
  const sent = Math.min(1240, t * 100)
  return (<Win title="Diwali offer · Hot leads" right={<em className="mw-live">● {t < 14 ? 'Sending' : 'Done'}</em>}>
    <div className="mw-rows">{PEOPLE.map(([a, n, c], i) => { const s = Math.max(0, Math.min(3, t - i * 2)); return (
      <div key={a} className="mw-row"><i style={{ background: c }}>{a}</i><span>{n}</span><small>{['Queued', 'Sent', 'Delivered', 'Read'][s]}</small>{s > 0 && <Tick s={s} />}</div>) })}</div>
    <div className="mw-prog"><motion.i animate={{ width: `${sent / 12.4}%` }} transition={{ duration: 0.5 }} /></div><div className="mw-foot"><span><b>{sent.toLocaleString('en-IN')}</b> sent</span><span><b>{Math.round(sent * 0.86).toLocaleString('en-IN')}</b> read</span><span className="mw-pct">{Math.round(sent / 12.4)}%</span></div>
  </Win>)
}

/* calendar: Google Calendar week view, event drops into Saturday 11 AM */
const DAYS = [['WED', 11], ['THU', 12], ['FRI', 13], ['SAT', 14], ['SUN', 15]]
function Cal() {
  const t = useTick(6, 1100)
  return (<Win title="Reminders" right={<span className="gc-nav"><u>Today</u>‹ › <b>December 2026</b></span>}>
    <div className="gc">
      <div className="gc-head"><span />{DAYS.map(([d, n]) => <div key={n} className={n === 14 ? 'now' : ''}><small>{d}</small><b>{n}</b></div>)}</div>
      <div className="gc-grid">
        <div className="gc-hrs"><small>10 AM</small><small>11 AM</small><small>12 PM</small></div>
        {DAYS.map(([, n]) => (<div key={n} className="gc-col">
          {n === 12 && <span className="gc-ev grey" style={{ top: 2 }}>Team call<small>10 – 10:30am</small></span>}
          {n === 15 && <span className="gc-ev green" style={{ top: 50 }}>Review<small>12pm</small></span>}
          {n === 14 && <AnimatePresence>{t >= 1 && <motion.span key="e" className="gc-ev" style={{ top: 26 }} initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ type: 'spring', stiffness: 360, damping: 22 }}>Call Priya<small>11am</small></motion.span>}</AnimatePresence>}
        </div>))}
        <i className="gc-line" />
      </div>
    </div>
  </Win>)
}

/* AI brain: real file uploads with progress */
const FILES = [['Price list.pdf', 'PDF', '#ef4444'], ['Services.docx', 'DOC', '#2563eb'], ['FAQ.txt', 'TXT', '#64748b']]
function Brain() {
  const t = useTick(9, 700)
  return (<Win title="AI Brain · Knowledge" right={<small className="mw-sub">{Math.min(3, Math.floor(t / 2))}/3 files</small>}>
    {FILES.map(([n, k, c], i) => { const p = Math.max(0, Math.min(1, (t - i * 2) / 2)); return (
      <div key={n} className="mw-row mw-file"><i style={{ background: c }}>{k}</i><span>{n}<em><motion.u animate={{ width: `${p * 100}%` }} transition={{ duration: 0.7, ease: 'linear' }} /></em></span><small>{p >= 1 ? 'Learned' : p > 0 ? 'Reading…' : 'Waiting'}</small></div>) })}
  </Win>)
}

/* leads: real logos, rows slide in, stage pill */
const FB = () => <svg viewBox="0 0 24 24" width="14" height="14"><circle cx="12" cy="12" r="12" fill="#1877f2" /><path d="M13.3 19v-6h2l.3-2.4h-2.3V9.2c0-.7.2-1.2 1.2-1.2h1.2V5.9c-.2 0-1-.1-1.8-.1-1.8 0-3 1.1-3 3.1v1.7h-2V13h2v6z" fill="#fff" /></svg>
const IG = () => <svg viewBox="0 0 24 24" width="14" height="14"><defs><linearGradient id="igg" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stopColor="#feda75" /><stop offset=".4" stopColor="#d62976" /><stop offset="1" stopColor="#4f5bd5" /></linearGradient></defs><rect width="24" height="24" rx="7" fill="url(#igg)" /><rect x="6" y="6" width="12" height="12" rx="4" fill="none" stroke="#fff" strokeWidth="1.8" /><circle cx="12" cy="12" r="2.8" fill="none" stroke="#fff" strokeWidth="1.8" /><circle cx="16.2" cy="7.8" r="1" fill="#fff" /></svg>
const CSV = () => <svg viewBox="0 0 24 24" width="14" height="14"><path d="M6 2h8l5 5v15H6z" fill="#21a366" /><path d="M14 2v5h5" fill="#107c41" /><text x="12.5" y="17" fontSize="5.5" fontWeight="800" fill="#fff" textAnchor="middle" fontFamily="sans-serif">CSV</text></svg>
const SRCI = { fb: FB, ig: IG, csv: CSV }
const LEADS = [['Meena R', '98421 xxxxx', 'fb', 'New'], ['Arjun P', '90030 xxxxx', 'ig', 'New'], ['Divya S', '97890 xxxxx', 'csv', 'Contacted'], ['Hari K', '99620 xxxxx', 'fb', 'New'], ['Lakshmi N', '81480 xxxxx', 'ig', 'Hot'], ['Vijay T', '94440 xxxxx', 'csv', 'New']]
function Src() {
  const t = useTick(600, 1800)
  const rows = [0, 1, 2, 3].map((k) => ({ id: t - k, l: LEADS[((t - k) % 6 + 6) % 6] }))
  return (<Win title="Leads" right={<small className="mw-sub">{128 + t} leads</small>}>
    <div className="ld-head"><span>Name</span><span>Source</span><span>Stage</span></div>
    <div className="ld-win"><motion.div key={t} className="ld-list" initial={{ y: -40 }} animate={{ y: 0 }} transition={{ duration: 0.6, ease }}>
      {rows.map(({ id, l: [n, ph, c, st] }, k) => { const I = SRCI[c]; return (
        <div key={id} className={`ld-row ${k === 0 ? 'fresh' : ''}`}><span><b>{n}</b><small>{ph}</small></span><span><I /></span><span><em className={`ld-st ${st}`}>{st}</em></span></div>) })}
    </motion.div></div>
  </Win>)
}

/* team: follow-up tasks get checked off */
const TASKS = [['AR', 'Arun', 'Call Priya back', '10:30', '#0d9488'], ['KA', 'Kavya', 'Send price list to Ravi', '12:00', '#3b82f6'], ['SA', 'Sam', 'Visit follow-up', '4:00', '#f97316']]
function Team() {
  const t = useTick(6, 1000)
  return (<Win title="Follow-ups · Today" right={<small className="mw-sub">{3 - Math.min(3, t)} due</small>}>
    {TASKS.map(([a, w, x, h, c], i) => { const d = i < t; return (
      <div key={a} className={`mw-row mw-task ${d ? 'done' : ''}`}><b className="mw-chk">{d && <motion.svg initial={{ pathLength: 0 }} viewBox="0 0 12 12" width="10" height="10"><motion.path d="M2 6.5l2.5 2.5L10 3" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.3 }} /></motion.svg>}</b><span>{x}</span><i style={{ background: c }}>{a}</i><small>{h}</small></div>) })}
  </Win>)
}

/* reports: bar chart with axis, grid and a tooltip on the latest day */
const REV = [32, 48, 41, 60, 54, 72, 88]
const DL = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
function Rep() {
  const t = useTick(4, 1600); const run = t !== 0
  return (<Win title="Reports · Revenue" right={<small className="mw-sub">This week</small>}>
    <div className="rp">
      <div className="rp-y"><small>₹90k</small><small>₹45k</small><small>0</small></div>
      <div className="rp-plot">
        <i className="rp-g" style={{ top: 0 }} /><i className="rp-g" style={{ top: '50%' }} /><i className="rp-g" style={{ bottom: 0 }} />
        {REV.map((v, k) => (<div key={k} className="rp-c"><motion.i className={k === 6 ? 'last' : ''} animate={{ height: run ? `${v}%` : '0%' }} transition={{ delay: run ? k * 0.08 : 0, duration: 0.6, ease }} />
          {k === 6 && t >= 2 && <motion.span className="rp-tip" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}>₹79,200</motion.span>}</div>))}
      </div>
      <span /><div className="rp-x">{DL.map((d) => <small key={d}>{d}</small>)}</div>
    </div>
  </Win>)
}
const MINI = [Camp, Cal, Brain, Src, Team, Rep]

const ITEMS = [
  { icon: IconBell, title: 'Bulk campaigns', text: 'Send an approved template to a filtered list, like every hot lead, and watch sent, delivered, read and replied counts live.' },
  { icon: IconLink, title: 'Follow-up reminders', text: 'Set a due date and see the next step for each enquiry.' },
  { icon: IconBook, title: 'AI Brain', text: 'Teach the AI your services, prices and policies once. It answers from that, and passes the chat to your team when it is unsure.' },
  { icon: IconTag, title: 'Leads from everywhere', text: 'Import leads from a CSV file or bring in Facebook and Instagram lead ads, then follow up on WhatsApp from the same place.' },
  { icon: IconTeam, title: 'Team and follow-up tasks', text: 'Give every lead an owner, add labels and follow-up tasks, and see who is waiting on a reply.' },
  { icon: IconLayers, title: 'Reports', text: 'See how many leads came in, how many became customers and the revenue they brought, day by day.' },
]

const GLOW = ['#25b463', '#2563eb', '#7c5cff', '#e0832a', '#0d9488', '#db2777']
function pose(d) {
  if (d < 0) return { x: -40, y: -140, rotate: -10, scale: 0.9, opacity: 0 }
  if (d === 0) return { x: 0, y: 0, rotate: 0, scale: 1, opacity: 1 }
  return { x: d * 34, y: d * 26, rotate: d * 3.5, scale: 1 - d * 0.06, opacity: d < 3 ? 1 - d * 0.22 : 0 }
}

function DeckCard({ it: { icon: Icon, title, text }, i, active }) {
  const Mini = MINI[i]; const d = i - active
  return (
    <motion.article className={`dk-card mc-${i} ${d === 0 ? 'on' : ''}`} style={{ zIndex: 20 - Math.abs(d) }}
      initial={false} animate={pose(d)} transition={{ type: 'spring', stiffness: 170, damping: 24 }}>
      <div className="dk-top"><span className="more-ico"><Icon width={20} height={20} /></span><span className="ms-num">0{i + 1} / 0{ITEMS.length}</span></div>
      <h3>{title}</h3>
      <p>{text}</p>
      <div className="dk-demo">{Math.abs(d) <= 1 && <Mini />}</div>
    </motion.article>
  )
}

export default function MoreFeatures() {
  const ref = useRef(null)
  const [active, setActive] = useState(0)
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] })
  useEffect(() => scrollYProgress.on('change', (v) => setActive(Math.min(ITEMS.length - 1, Math.floor(v * ITEMS.length * 0.999)))), [scrollYProgress])
  const go = (i) => { const el = ref.current; if (!el) return; const top = el.getBoundingClientRect().top + window.scrollY; const h = el.offsetHeight - window.innerHeight; window.scrollTo({ top: top + h * (i + 0.5) / ITEMS.length, behavior: 'smooth' }) }
  return (
    <section className="more dk" ref={ref}>
      <div className="dk-pin">
        <div className="wrap dk-grid">
          <div className="dk-side">
            <p className="eyebrow"><span className="dot" /> And there is more</p>
            <h2>One place for every WhatsApp customer, <em>from first message to repeat order</em>.</h2>
            <ol className="dk-list">{ITEMS.map((it, i) => (
              <li key={it.title} className={i === active ? 'on' : i < active ? 'past' : ''} onClick={() => go(i)}>
                <i>0{i + 1}</i><span>{it.title}</span>
              </li>))}</ol>
          </div>
          <div className="dk-stage"><motion.i className="dk-glow" animate={{ backgroundColor: GLOW[active] }} transition={{ duration: 0.8 }} /><i className="dk-ring" /><i className="dk-ring r2" />{ITEMS.map((it, i) => <DeckCard key={it.title} it={it} i={i} active={active} />)}</div>
        </div>
      </div>
      <div className="dk-mobile wrap">{ITEMS.map(({ icon: Icon, title, text }, i) => { const Mini = MINI[i]; return (
        <article key={title} className={`dk-card mc-${i} on`}><div className="dk-top"><span className="more-ico"><Icon width={20} height={20} /></span><span className="ms-num">0{i + 1} / 06</span></div><h3>{title}</h3><p>{text}</p><div className="dk-demo"><Mini /></div></article>) })}</div>
    </section>
  )
}
