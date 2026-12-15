import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence, useInView, useReducedMotion } from 'framer-motion'
import { IconBell, IconBook, IconLink, IconTag, IconLayers, IconTeam } from '../components/Icons'

const ease = [0.22, 1, 0.36, 1]

function useCountUp(target, active, duration = 1100, decimals = 0) {
  const [val, setVal] = useState(0)
  useEffect(() => {
    if (!active) return
    let raf = 0
    const start = performance.now()
    const tick = (now) => {
      const p = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - p, 3)
      setVal(Number((target * eased).toFixed(decimals)))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, active, duration, decimals])
  return val
}

function CampaignMini({ active }) {
  const reduce = useReducedMotion()
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (!active || reduce) return
    const id = setInterval(() => setTick((t) => (t + 1) % 3), 2600)
    return () => clearInterval(id)
  }, [active, reduce])

  const sentTarget = 1240 + tick * 6
  const repliedTarget = 212 + tick * 2
  const sent = useCountUp(sentTarget, active, 900)
  const readPct = useCountUp(86, active, 1000)
  const replied = useCountUp(repliedTarget, active, 1100)

  return (
    <div className="mm mm-camp">
      <div className="mm-camp-top">
        <span className="mm-live"><i />LIVE</span>
        <span className="mm-camp-pct">{readPct}% read</span>
      </div>
      <div className="mm-bar">
        <motion.i
          initial={{ scaleX: 0 }}
          animate={active ? { scaleX: 0.86 + tick * 0.02 } : { scaleX: 0 }}
          transition={{ duration: 1.1, ease }}
        />
        {!reduce && active && (
          <motion.span
            className="mm-bar-sheen"
            animate={{ x: ['-40%', '140%'] }}
            transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut', repeatDelay: 0.8 }}
          />
        )}
      </div>
      <div className="mm-camp-stats">
        <span><b>{sent.toLocaleString('en-IN')}</b> sent</span>
        <span><b>{readPct}%</b> read</span>
        <span><b>{replied}</b> replied</span>
      </div>
    </div>
  )
}

function CalendarMini({ active }) {
  const reduce = useReducedMotion()
  const [step, setStep] = useState(0)
  useEffect(() => {
    if (!active || reduce) { setStep(2); return }
    setStep(0)
    const cycle = () => {
      setStep(0)
      const t1 = setTimeout(() => setStep(1), 1100)
      const t2 = setTimeout(() => setStep(2), 2200)
      return [t1, t2]
    }
    let timers = cycle()
    const loop = setInterval(() => { timers = cycle() }, 5200)
    return () => { timers.forEach(clearTimeout); clearInterval(loop) }
  }, [active, reduce])

  return (
    <div className="mm mm-cal">
      <motion.span
        className="mm-date"
        animate={step >= 1 ? { scale: [0.92, 1.06, 1], rotate: [0, -3, 0] } : { scale: 1 }}
        transition={{ type: 'spring', stiffness: 420, damping: 18 }}
      >
        <small>SAT</small>
        <b>14</b>
      </motion.span>
      <div className="mm-cal-info">
        <b>11:00 AM · Site visit</b>
        <AnimatePresence mode="wait">
          {step === 0 && (
            <motion.small key="s0" className="mm-cal-muted" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.25 }}>
              Checking calendar slot…
            </motion.small>
          )}
          {step === 1 && (
            <motion.small key="s1" className="mm-cal-muted" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.25 }}>
              Creating Google Meet…
            </motion.small>
          )}
          {step >= 2 && (
            <motion.small key="s2" className="mm-cal-ok" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.28 }}>
              <svg viewBox="0 0 14 14" width="12" height="12" aria-hidden="true">
                <motion.path
                  d="M2.5 7.5 L5.5 10.5 L11.5 4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.4, ease }}
                />
              </svg>
              Google Meet link sent
            </motion.small>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}

function BrainMini({ active }) {
  const reduce = useReducedMotion()
  const tags = ['Services', 'Prices', 'Policies']
  const [idx, setIdx] = useState(0)
  useEffect(() => {
    if (!active || reduce) return
    const id = setInterval(() => setIdx((i) => (i + 1) % tags.length), 1400)
    return () => clearInterval(id)
  }, [active, reduce, tags.length])

  return (
    <div className="mm mm-brain">
      <div className="mm-brain-tags">
        {tags.map((t, i) => (
          <motion.span
            key={t}
            className={idx === i ? 'is-active' : ''}
            animate={idx === i && !reduce ? { y: -2, scale: 1.04 } : { y: 0, scale: 1 }}
            transition={{ type: 'spring', stiffness: 420, damping: 22 }}
          >
            {t}
          </motion.span>
        ))}
      </div>
      <motion.em
        key={idx}
        initial={reduce ? false : { opacity: 0.7, x: -3 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.35, ease }}
      >
        ✦ {42 + idx} answers learned
      </motion.em>
    </div>
  )
}

function LeadsMini({ active }) {
  const reduce = useReducedMotion()
  const [pulse, setPulse] = useState(0)
  useEffect(() => {
    if (!active || reduce) return
    const id = setInterval(() => setPulse((p) => (p + 1) % 3), 1500)
    return () => clearInterval(id)
  }, [active, reduce])

  const sources = [
    ['fb', 'Facebook'],
    ['ig', 'Instagram'],
    ['csv', 'CSV'],
  ]

  return (
    <div className="mm mm-src">
      <div className="mm-src-pills">
        {sources.map(([cls, label], i) => (
          <motion.span
            key={cls}
            className={cls}
            animate={pulse === i && !reduce ? { scale: [1, 1.08, 1], y: [0, -2, 0] } : { scale: 1, y: 0 }}
            transition={{ duration: 0.45, ease }}
          >
            {label}
          </motion.span>
        ))}
      </div>
      <div className="mm-src-track" aria-hidden="true">
        <i className="mm-src-line" />
        {!reduce && active && (
          <motion.b
            key={pulse}
            className="mm-src-dot"
            initial={{ left: '0%', opacity: 0, scale: 0.6 }}
            animate={{ left: '85%', opacity: [0, 1, 1, 0], scale: [0.6, 1.1, 1, 0.7] }}
            transition={{ duration: 1.1, ease }}
          />
        )}
      </div>
      <motion.b
        className="mm-src-dest"
        key={pulse}
        animate={!reduce ? { scale: [1, 1.1, 1] } : undefined}
        transition={{ duration: 0.35, delay: 0.85 }}
      >
        Leads <em>+{pulse + 1}</em>
      </motion.b>
    </div>
  )
}

function TeamMini({ active }) {
  const reduce = useReducedMotion()
  const [step, setStep] = useState(0)
  const owners = [
    ['Ar', 'Arun · 3 follow-ups due'],
    ['Ka', 'Kavya · 2 replies waiting'],
    ['Sa', 'Sam · 1 visit confirmed'],
  ]

  useEffect(() => {
    if (!active || reduce) return
    const id = setInterval(() => setStep((s) => (s + 1) % owners.length), 2400)
    return () => clearInterval(id)
  }, [active, reduce, owners.length])

  return (
    <div className="mm mm-team">
      <div className="mm-team-avs">
        {owners.map(([abbr], i) => (
          <motion.i
            key={abbr}
            className={step === i ? 'on' : ''}
            initial={{ opacity: 0, scale: 0.6, x: -8 }}
            animate={active ? { opacity: 1, scale: step === i && !reduce ? 1.1 : 1, x: 0 } : { opacity: 0 }}
            transition={{ type: 'spring', stiffness: 380, damping: 20, delay: i * 0.08 }}
          >
            {abbr}
          </motion.i>
        ))}
      </div>
      <AnimatePresence mode="wait">
        <motion.span
          key={step}
          initial={reduce ? false : { opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -5 }}
          transition={{ duration: 0.25, ease }}
        >
          {owners[step][1]}
        </motion.span>
      </AnimatePresence>
    </div>
  )
}

function ReportsMini({ active }) {
  const reduce = useReducedMotion()
  const bars = [40, 64, 52, 80, 70, 96]
  const rev = useCountUp(2.4, active, 1100, 1)

  return (
    <div className="mm mm-rep">
      <div className="mm-rep-bars">
        {bars.map((h, k) => (
          <motion.i
            key={k}
            style={{ height: `${h}%` }}
            initial={{ scaleY: 0.1 }}
            animate={
              active
                ? reduce
                  ? { scaleY: 1 }
                  : { scaleY: [0.15, 1, 0.92, 1] }
                : { scaleY: 0.1 }
            }
            transition={{
              duration: 1.8,
              delay: k * 0.09,
              ease,
              repeat: active && !reduce ? Infinity : 0,
              repeatDelay: 2.2,
            }}
          />
        ))}
      </div>
      <div className="mm-rep-meta">
        <span>₹{rev.toFixed(1)}L this month</span>
        <motion.em
          initial={{ opacity: 0, scale: 0.8 }}
          animate={active ? { opacity: 1, scale: 1 } : { opacity: 0 }}
          transition={{ delay: 0.5, type: 'spring', stiffness: 360, damping: 18 }}
        >
          +18% ↑
        </motion.em>
      </div>
    </div>
  )
}

const MINI = [CampaignMini, CalendarMini, BrainMini, LeadsMini, TeamMini, ReportsMini]

const ITEMS = [
  { icon: IconBell, title: 'Bulk campaigns', text: 'Send an approved template to a filtered list, like every hot lead, and watch sent, delivered, read and replied counts live.' },
  { icon: IconLink, title: 'Bookings with Google Calendar', text: 'The AI can book a slot from a WhatsApp chat, add it to your Google Calendar and share a Google Meet link when you need one.' },
  { icon: IconBook, title: 'AI Brain', text: 'Teach the AI your services, prices and policies once. It answers from that, and passes the chat to your team when it is unsure.' },
  { icon: IconTag, title: 'Leads from everywhere', text: 'Import leads from a CSV file or bring in Facebook and Instagram lead ads, then follow up on WhatsApp from the same place.' },
  { icon: IconTeam, title: 'Team and follow-up tasks', text: 'Give every lead an owner, add labels and follow-up tasks, and see who is waiting on a reply.' },
  { icon: IconLayers, title: 'Reports', text: 'See how many leads came in, how many became customers and the revenue they brought, day by day.' },
]

function spotlight(e) {
  const r = e.currentTarget.getBoundingClientRect()
  e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`)
  e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`)
}

export default function MoreFeatures() {
  const gridRef = useRef(null)
  const inView = useInView(gridRef, { once: false, amount: 0.2 })

  return (
    <section className="more">
      <div className="wrap">
        <motion.div
          className="section-head more-head"
          initial={{ opacity: 0, y: 26 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.5 }}
          transition={{ duration: 0.7, ease }}
        >
          <p className="eyebrow"><span className="dot" /> And there is more</p>
          <h2>One place for every WhatsApp customer, <em>from first message to repeat order</em>.</h2>
        </motion.div>
        <div ref={gridRef} className="more-grid">
          {ITEMS.map(({ icon: Icon, title, text }, i) => {
            const Mini = MINI[i]
            return (
              <motion.article
                key={title}
                className={`more-card mc-${i}`}
                onPointerMove={spotlight}
                initial={{ opacity: 0, y: 36 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.25 }}
                transition={{ delay: (i % 3) * 0.09, duration: 0.65, ease }}
                whileHover={{ y: -6 }}
              >
                <span className="more-ico"><Icon width={20} height={20} /></span>
                <h3>{title}</h3>
                <p>{text}</p>
                <Mini active={inView} />
              </motion.article>
            )
          })}
        </div>
      </div>
    </section>
  )
}
