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
const fade = { initial: { opacity: 0, y: 8, scale: 0.96 }, animate: { opacity: 1, y: 0, scale: 1 }, exit: { opacity: 0, y: -6 }, transition: { duration: 0.35, ease: [0.22, 1, 0.36, 1] } }

function Camp() {
  const t = useTick(5, 1300); const run = t >= 1 && t <= 3
  const sent = useCount(1240, run), read = useCount(86, run, 1800), rep = useCount(212, run, 2000)
  return (<div className="mm mm2 mm-camp2">
    <div className="mm-row"><span className={`mm-status ${run ? 'live' : t === 4 ? 'done' : ''}`}>{run ? '● Sending' : t === 4 ? '✓ Finished' : 'Starting…'}</span><small>Hot leads · Diwali offer</small></div>
    <div className="mm-track"><motion.i animate={{ width: run || t === 4 ? '100%' : '0%' }} transition={{ duration: run ? 3.6 : 0.3, ease: 'linear' }} /></div>
    <div className="mm-row"><span><b>{sent.toLocaleString('en-IN')}</b> sent</span><span><b>{read}%</b> read</span><span><b>{rep}</b> replied</span></div>
  </div>)
}
function Cal() {
  const t = useTick(5, 1300)
  return (<div className="mm mm2 mm-cal2"><AnimatePresence mode="wait">
    {t <= 1 && <motion.div key="a" className="mm-chat" {...fade}><span className="in">Can I visit on Saturday?</span>{t === 1 && <motion.span className="out" {...fade}>11:00 AM is free ✓</motion.span>}</motion.div>}
    {t >= 2 && <motion.div key="b" className="mm-ev" {...fade}><span className="mm-date"><small>SAT</small><b>14</b></span><span><b>11:00 AM · Site visit</b><small>{t >= 3 ? '✓ Google Meet link sent' : 'Adding to Google Calendar…'}</small></span></motion.div>}
  </AnimatePresence></div>)
}
const KB = ['Services', 'Prices', 'Policies', 'Timings']
function Brain() {
  const t = useTick(6, 1000); const n = Math.min(t, 4)
  const c = useCount(43, t >= 4, 900)
  return (<div className="mm mm2 mm-brain2">
    <div className="mm-row mm-kb">{KB.map((k, i) => <span key={k} className={i < n ? 'on' : ''}>{i < n ? '✓ ' : ''}{k}</span>)}</div>
    <div className="mm-row"><em>✦ {t >= 4 ? `${c} answers learned` : 'Reading your files…'}</em></div>
  </div>)
}
const SRC = [['fb', 'Facebook'], ['ig', 'Instagram'], ['csv', 'CSV']]
function Src() {
  const t = useTick(30, 700)
  return (<div className="mm mm2 mm-src2">
    <div className="mm-srcs">{SRC.map(([c, l], i) => <span key={c} className={`${c} ${t % 3 === i ? 'ping' : ''}`}>{l}</span>)}</div>
    <div className="mm-lane"><motion.i key={t} className={SRC[t % 3][0]} initial={{ x: 0, opacity: 0 }} animate={{ x: 60, opacity: [0, 1, 1, 0] }} transition={{ duration: 0.65, ease: 'easeInOut' }} /></div>
    <span className="mm-leads"><b>Leads</b><motion.em key={t} initial={{ scale: 1.4 }} animate={{ scale: 1 }}>{120 + t}</motion.em></span>
  </div>)
}
const TASKS = [['Ar', 'Call Priya back'], ['Ka', 'Send price list'], ['Sa', 'Visit follow-up']]
function Team() {
  const t = useTick(5, 1100)
  return (<div className="mm mm2 mm-team2">
    {TASKS.map(([w, x], i) => <div key={w} className={`mm-task ${i < t ? 'done' : ''}`}><i>{w}</i><span>{x}</span><b>{i < t ? '✓' : ''}</b></div>)}
  </div>)
}
const BARS = [40, 64, 52, 80, 70, 96]
function Rep() {
  const t = useTick(4, 1500); const run = t !== 0
  const v = useCount(24, run, 1600)
  return (<div className="mm mm2 mm-rep2">
    <div className="mm-bars">{BARS.map((h, k) => <motion.i key={k} animate={{ height: run ? `${h}%` : '6%' }} transition={{ delay: run ? k * 0.12 : 0, duration: 0.6, ease: [0.22, 1, 0.36, 1] }} />)}</div>
    <span className="mm-sum"><b>₹{(v / 10).toFixed(1)}L</b><small>this month</small>{t >= 2 && <motion.em {...fade}>+18% ↑</motion.em>}</span>
  </div>)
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
