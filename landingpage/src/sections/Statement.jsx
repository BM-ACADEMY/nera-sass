import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { gsap, useGSAP } from '../lib/gsap'
import { IconChat, IconUser, IconBell, IconCheck } from '../components/Icons'

const LINE = 'Your customers are already on WhatsApp. Getnera makes sure every one of them gets'

// Loops a small step counter while the card is on screen, so each demo replays.
function useLoop(steps, ms) {
  const ref = useRef(null)
  const [step, setStep] = useState(0)
  const [on, setOn] = useState(false)
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setOn(e.isIntersecting), { threshold: 0.4 })
    if (ref.current) io.observe(ref.current)
    return () => io.disconnect()
  }, [])
  useEffect(() => {
    if (!on) return
    const t = setTimeout(() => setStep((s) => (s + 1) % steps), ms[step] ?? 1200)
    return () => clearTimeout(t)
  }, [on, step])
  return [ref, step]
}

const pop = { initial: { opacity: 0, y: 14, scale: 0.9 }, animate: { opacity: 1, y: 0, scale: 1 }, exit: { opacity: 0, y: -10, scale: 0.95 }, transition: { type: 'spring', stiffness: 340, damping: 24 } }

const CHATS = [
  { n: 'Aakash', c: '#25b463', q: 'Do you deliver to Madurai?', a: 'Yes! Free delivery in 2 days 🚚' },
  { n: 'Priya', c: '#7c5cff', q: 'Price for the 1BHK?', a: 'Starts at ₹38L. Sending the brochure 📄' },
  { n: 'Ravi', c: '#e0832a', q: 'Open on Sunday?', a: 'Yes, 10 AM to 6 PM. Book a slot? 📅' },
]

// Three customers in a row: question in, AI typing, answer out, timer ticks.
function ReplyDemo() {
  const [ref, s] = useLoop(9, [500, 900, 1200, 900, 1100, 900, 1100, 1300, 2200])
  const done = s >= 2 ? 1 + (s >= 5 ? 1 : 0) + (s >= 7 ? 1 : 0) : 0
  return (
    <div className="st-demo st-stage" ref={ref}>
      <div className="st-glow" />
      <div className="st-inbox">
        {CHATS.map((c, i) => {
          const shown = s >= i * 2.5
          const answered = done > i
          return (
            <AnimatePresence key={c.n}>
              {shown && (
                <motion.div className={`st-thread ${answered ? 'done' : ''}`} {...pop} transition={{ ...pop.transition, delay: 0.05 }}>
                  <i style={{ background: c.c }}>{c.n[0]}</i>
                  <div>
                    <b>{c.n} <small>{answered ? 'Replied' : 'Waiting'}</small></b>
                    <span className="st-q">{c.q}</span>
                    <AnimatePresence mode="wait">
                      {answered
                        ? <motion.span key="a" className="st-a" initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }}><em>✦ AI</em> {c.a}</motion.span>
                        : <motion.span key="t" className="st-dots" exit={{ opacity: 0 }}><i /><i /><i /></motion.span>}
                    </AnimatePresence>
                  </div>
                  {answered && <motion.span className="st-tick" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 14 }}><IconCheck width={11} height={11} /></motion.span>}
                </motion.div>
              )}
            </AnimatePresence>
          )
        })}
      </div>
      <div className="st-foot">
        <span><b>{done}</b>/3 answered</span>
        <span className="st-pill">avg reply <b>8s</b></span>
      </div>
    </div>
  )
}

const TEAM = [
  { k: 'Ar', n: 'Arun', role: 'Sales', x: 18 },
  { k: 'Ka', n: 'Kavya', role: 'Support', x: 50 },
  { k: 'Sa', n: 'Sam', role: 'Sales', x: 82 },
]

// A new lead drops in, routing lines light up, one teammate gets it.
function OwnerDemo() {
  const [ref, s] = useLoop(5, [700, 1100, 1300, 1200, 2400])
  return (
    <div className="st-demo st-stage" ref={ref}>
      <div className="st-glow" />
      <AnimatePresence>
        {s >= 1 && (
          <motion.div key="lead" className="st-leadcard" initial={{ opacity: 0, y: -40, rotate: -6 }} animate={{ opacity: 1, y: 0, rotate: 0 }} exit={{ opacity: 0, scale: 0.9 }} transition={{ type: 'spring', stiffness: 260, damping: 18 }}>
            <i>A</i><div><b>Aakash</b><small>Delivery enquiry · Madurai</small></div><em className="st-tag">New lead</em>
          </motion.div>
        )}
      </AnimatePresence>
      <motion.div className={`st-hub ${s >= 2 ? 'on' : ''}`} animate={s === 2 ? { scale: [1, 1.12, 1] } : { scale: 1 }} transition={{ duration: 0.6, repeat: s === 2 ? Infinity : 0 }}>
        <img src="/logo.png" alt="Getnera" width="36" height="36" />
      </motion.div>
      <svg className="st-routes" viewBox="0 0 100 60" preserveAspectRatio="none" aria-hidden="true">
        {TEAM.map((t, i) => (
          <path key={t.k} d={`M50 0 C50 30, ${t.x} 26, ${t.x} 58`} className={`${s >= 2 ? 'scan' : ''} ${s >= 3 && i === 0 ? 'win' : ''} ${s >= 3 && i !== 0 ? 'off' : ''}`} style={{ animationDelay: `${i * 0.15}s` }} />
        ))}
        {s >= 3 && <circle r="2.2" className="st-runner"><animateMotion dur="0.9s" fill="freeze" path={`M50 0 C50 30, ${TEAM[0].x} 26, ${TEAM[0].x} 58`} /></circle>}
      </svg>
      <div className="st-teamrow">
        {TEAM.map((t, i) => (
          <motion.div key={t.k} className={`st-member ${s >= 3 && i === 0 ? 'on' : ''} ${s >= 3 && i !== 0 ? 'dim' : ''}`} animate={s === 2 ? { y: [0, -6, 0] } : { y: 0 }} transition={{ delay: i * 0.12, duration: 0.45 }}>
            <i>{t.k}</i><b>{t.n}</b><small>{t.role}</small>
          </motion.div>
        ))}
      </div>
      <div className="st-foot">
        <AnimatePresence mode="wait">
          <motion.span key={s >= 4 ? 'y' : 'n'} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}>
            {s >= 4 ? <>Assigned to <b>Arun</b> · notified ✓</> : s >= 2 ? 'Matching by area and workload…' : s >= 1 ? 'New enquiry from Aakash' : 'Waiting for enquiries'}
          </motion.span>
        </AnimatePresence>
        <span className="st-pill">0 unassigned</span>
      </div>
    </div>
  )
}

const STEPS_F = [
  { d: 'Day 1', t: 'Thanks for your enquiry 🙏' },
  { d: 'Day 3', t: 'Your order ships tomorrow 🚚' },
  { d: 'Day 7', t: 'How was it? Rate us ⭐' },
]

// A timeline: the dot travels, each reminder goes out and turns blue-ticked.
function FollowDemo() {
  const [ref, s] = useLoop(6, [700, 1200, 1200, 1200, 1000, 2200])
  const sent = Math.min(3, Math.max(0, s - 0))
  return (
    <div className="st-demo st-stage" ref={ref}>
      <div className="st-glow" />
      <div className="st-tl">
        <div className="st-tl-line"><motion.i animate={{ height: `${Math.min(100, (sent / 3) * 100)}%` }} transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }} /></div>
        {STEPS_F.map((f, i) => {
          const on = sent > i
          return (
            <div key={f.d} className={`st-tl-item ${on ? 'on' : ''}`}>
              <motion.span className="st-tl-dot" animate={on ? { scale: [1, 1.4, 1] } : { scale: 1 }} transition={{ duration: 0.5 }}>{on && <IconCheck width={10} height={10} />}</motion.span>
              <div className="st-tl-card">
                <small>{f.d} · 6:00 PM</small>
                <span>{f.t}</span>
                <em className={on ? (s >= i + 2 ? 'read' : 'sent') : ''}>{on ? '✓✓' : 'Scheduled'}</em>
              </div>
            </div>
          )
        })}
      </div>
      <div className="st-foot">
        <span><b>{sent}</b> sent automatically</span>
        <span className="st-pill">0 forgotten</span>
      </div>
    </div>
  )
}

// Card that tilts toward the cursor with a soft spotlight.
function TiltCard({ className, children, delay }) {
  const el = useRef(null)
  const move = (e) => {
    const r = el.current.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height
    el.current.style.setProperty('--mx', `${x * 100}%`)
    el.current.style.setProperty('--my', `${y * 100}%`)
    el.current.style.setProperty('--rx', `${(0.5 - y) * 6}deg`)
    el.current.style.setProperty('--ry', `${(x - 0.5) * 8}deg`)
  }
  const leave = () => { el.current.style.setProperty('--rx', '0deg'); el.current.style.setProperty('--ry', '0deg') }
  return (
    <motion.article ref={el} className={className} onMouseMove={move} onMouseLeave={leave}
      initial={{ opacity: 0, y: 50, scale: 0.94 }} whileInView={{ opacity: 1, y: 0, scale: 1 }} viewport={{ once: true, margin: '-60px' }}
      transition={{ delay, duration: 0.8, ease: [0.22, 1, 0.36, 1] }}>
      {children}
    </motion.article>
  )
}

const PILLARS = [
  { key: 'reply', word: 'a reply', icon: IconChat, title: 'Every message gets a reply', text: 'AI answers the common questions in seconds, day or night.', Demo: ReplyDemo },
  { key: 'owner', word: 'an owner', icon: IconUser, title: 'Every lead gets an owner', text: 'Each enquiry lands with the right person on your team.', Demo: OwnerDemo },
  { key: 'follow', word: 'a follow-up', icon: IconBell, title: 'Every customer gets a follow-up', text: 'Reminders and updates go out on time, without anyone remembering.', Demo: FollowDemo },
]

export default function Statement() {
  const root = useRef(null)

  useGSAP(
    () => {
      gsap.fromTo('.st-word', { opacity: 0.15 }, {
        opacity: 1, stagger: 0.08, ease: 'none',
        scrollTrigger: { trigger: root.current, start: 'top 75%', end: 'top 15%', scrub: true },
      })
    },
    { scope: root },
  )

  return (
    <section className="statement2" ref={root}>
      <div className="wrap">
        <p className="eyebrow st-eyebrow"><span className="dot" /> Why Getnera</p>
        <h2 className="st-text">
          {LINE.split(' ').map((w, i) => <span key={i} className="st-word">{w} </span>)}
          {PILLARS.map((p, i) => (
            <span key={p.key} className="st-word">
              <span className={`st-chip st-${p.key}`}><p.icon width={18} height={18} />{p.word}</span>
              {i === 0 ? ', ' : i === 1 ? ' and ' : '.'}
            </span>
          ))}
        </h2>

        <div className="st-grid">
          {PILLARS.map((p, i) => (
            <TiltCard key={p.key} className={`st-card st-card2 st-${p.key}`} delay={i * 0.14}>
              <p.Demo />
              <div className="st-copy">
                <span className="st-ico"><p.icon width={20} height={20} /></span>
                <h3>{p.title}</h3>
                <p>{p.text}</p>
              </div>
            </TiltCard>
          ))}
        </div>
      </div>
    </section>
  )
}
