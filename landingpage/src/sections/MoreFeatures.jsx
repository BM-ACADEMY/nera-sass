import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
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
  <div className="mw"><div className="mw-top"><span className="mw-dots"><i /><i /><i /></span><b>{title}</b>{right}</div><div className="mw-body">{children}</div></div>
)
const Tick = ({ s }) => (
  <svg className={`mw-tick s${s}`} viewBox="0 0 18 12" width="16" height="11"><path d="M1 6.5l3 3L10 2" /><path d="M7 9.5L14 2" /></svg>
)

/* campaign: real recipient rows, ticks turn sent → delivered → read */
const PEOPLE = [['PS', 'Priya S', '#f97316'], ['RK', 'Ravi K', '#3b82f6'], ['AM', 'Anitha M', '#a855f7']]
function Camp() {
  const t = useTick(10, 600)
  const sent = Math.min(1240, t * 155)
  return (<Win title="Diwali offer · Hot leads" right={<em className="mw-live">● {t < 8 ? 'Sending' : 'Done'}</em>}>
    {PEOPLE.map(([a, n, c], i) => { const s = Math.max(0, Math.min(3, t - i * 2)); return (
      <div key={a} className="mw-row"><i style={{ background: c }}>{a}</i><span>{n}</span><small>{['Queued', 'Sent', 'Delivered', 'Read'][s]}</small>{s > 0 && <Tick s={s} />}</div>) })}
    <div className="mw-foot"><span><b>{sent.toLocaleString('en-IN')}</b> sent</span><span><b>{Math.round(sent * 0.86).toLocaleString('en-IN')}</b> read</span></div>
  </Win>)
}

/* calendar: a real week strip, the event drops into Saturday */
const DAYS = [['Wed', 11], ['Thu', 12], ['Fri', 13], ['Sat', 14], ['Sun', 15]]
function Cal() {
  const t = useTick(6, 1100)
  return (<Win title="Google Calendar" right={<small className="mw-sub">Dec 2026</small>}>
    <div className="mw-cal">{DAYS.map(([d, n]) => (
      <div key={n} className={`mw-day ${n === 14 ? 'sel' : ''}`}><small>{d}</small><b>{n}</b>
        {n === 12 && <span className="mw-ev old">10:00 Call</span>}
        {n === 14 && <AnimatePresence>{t >= 1 && <motion.span key="ev" className="mw-ev" initial={{ opacity: 0, y: -18, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0 }} transition={{ type: 'spring', stiffness: 380, damping: 22 }}>11:00 Site visit</motion.span>}</AnimatePresence>}
      </div>))}</div>
    <div className="mw-foot"><AnimatePresence mode="wait"><motion.span key={t >= 3 ? 'm' : t >= 1 ? 'b' : 'w'} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
      {t >= 3 ? <><b className="mw-ok">✓</b> Meet link sent on WhatsApp</> : t >= 1 ? 'Booked from chat with Priya S' : 'Checking free slots…'}</motion.span></AnimatePresence></div>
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

/* leads: new rows slide in at the top with their source */
const LEADS = [['Meena R', 'Facebook', 'fb'], ['Arjun P', 'Instagram', 'ig'], ['Divya S', 'CSV', 'csv'], ['Hari K', 'Facebook', 'fb'], ['Lakshmi N', 'Instagram', 'ig'], ['Vijay T', 'CSV', 'csv']]
function Src() {
  const t = useTick(600, 1400)
  const rows = [0, 1, 2].map((k) => ({ id: t - k, l: LEADS[((t - k) % 6 + 6) % 6] }))
  return (<Win title="Leads" right={<small className="mw-sub">{128 + t} total</small>}>
    <AnimatePresence initial={false}>{rows.map(({ id, l: [n, s, c] }, k) => (
      <motion.div key={id} layout className="mw-row" initial={{ opacity: 0, y: -14 }} animate={{ opacity: 1 - k * 0.2, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.45, ease }}>
        <i className={`mw-src ${c}`} /><span>{n}</span>{k === 0 && <em className="mw-new">New</em>}<small className={`mw-tag ${c}`}>{s}</small></motion.div>))}</AnimatePresence>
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

/* reports: a real line chart drawing in */
function Rep() {
  const t = useTick(4, 1600); const run = t !== 0
  const v = useCount(24, run, 1400)
  const d = 'M0 52 C 20 48, 30 40, 45 42 S 75 26, 90 30 S 120 14, 140 18 S 170 6, 190 4'
  return (<Win title="Revenue" right={<small className="mw-sub">Last 30 days</small>}>
    <div className="mw-chart">
      <svg viewBox="0 0 190 60" preserveAspectRatio="none">
        <defs><linearGradient id="mwg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="currentColor" stopOpacity=".25" /><stop offset="1" stopColor="currentColor" stopOpacity="0" /></linearGradient></defs>
        <motion.path d={`${d} L190 60 L0 60Z`} fill="url(#mwg)" animate={{ opacity: run ? 1 : 0 }} transition={{ duration: 0.6, delay: run ? 0.6 : 0 }} />
        <motion.path d={d} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" animate={{ pathLength: run ? 1 : 0 }} transition={{ duration: run ? 1.4 : 0.3, ease }} />
      </svg>
      <div className="mw-kpi"><b>₹{(v / 10).toFixed(1)}L</b>{t >= 2 && <motion.em initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}>+18% ↑</motion.em>}</div>
    </div>
  </Win>)
}
const MINI = [Camp, Cal, Brain, Src, Team, Rep]

const ITEMS = [
  { icon: IconBell, title: 'Bulk campaigns', text: 'Send an approved template to a filtered list, like every hot lead, and watch sent, delivered, read and replied counts live.' },
  { icon: IconLink, title: 'Bookings with Google Calendar', text: 'The AI can book a slot from a WhatsApp chat, add it to your Google Calendar and share a Google Meet link when you need one.' },
  { icon: IconBook, title: 'AI Brain', text: 'Teach the AI your services, prices and policies once. It answers from that, and passes the chat to your team when it is unsure.' },
  { icon: IconTag, title: 'Leads from everywhere', text: 'Import leads from a CSV file or bring in Facebook and Instagram lead ads, then follow up on WhatsApp from the same place.' },
  { icon: IconTeam, title: 'Team and follow-up tasks', text: 'Give every lead an owner, add labels and follow-up tasks, and see who is waiting on a reply.' },
  { icon: IconLayers, title: 'Reports', text: 'See how many leads came in, how many became customers and the revenue they brought, day by day.' },
]

export default function MoreFeatures() {
  return (
    <section className="more">
      <div className="wrap">
        <div className="section-head more-head">
          <p className="eyebrow"><span className="dot" /> And there is more</p>
          <h2>One place for every WhatsApp customer, <em>from first message to repeat order</em>.</h2>
        </div>
        <div className="more-grid">
          {ITEMS.map(({ icon: Icon, title, text }, i) => { const Mini = MINI[i]; return (
            <motion.article key={title} className={`more-card mc-${i}`}
              initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.3 }}
              transition={{ delay: (i % 3) * 0.1, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}>
              <span className="more-ico"><Icon width={20} height={20} /></span>
              <h3>{title}</h3>
              <p>{text}</p>
              <Mini />
            </motion.article>
          ) })}
        </div>
      </div>
    </section>
  )
}
