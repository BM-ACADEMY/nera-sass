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

const pop = { initial: { opacity: 0, y: 10, scale: 0.9 }, animate: { opacity: 1, y: 0, scale: 1 }, exit: { opacity: 0, scale: 0.95 }, transition: { type: 'spring', stiffness: 320, damping: 24 } }

function ReplyDemo() {
  const [ref, s] = useLoop(5, [700, 1100, 1300, 1600, 2600])
  return (
    <div className="st-demo st-zoom" ref={ref}>
      <div className="st-chat-h"><i>A</i><div><b>Aakash</b><small>{s === 2 ? 'Getnera AI is typing…' : 'online'}</small></div></div>
      <AnimatePresence>
        {s >= 1 && <motion.div key="q" className="st-b in" {...pop}>Hi, do you deliver to Madurai?</motion.div>}
        {s === 2 && <motion.div key="d" className="st-b out st-dots" {...pop}><i /><i /><i /></motion.div>}
        {s >= 3 && <motion.div key="a" className="st-b out" {...pop}><em>✦ AI reply</em>Hi Aakash 👋 Yes! Free delivery to Madurai in 2 days 🚚</motion.div>}
        {s >= 4 && <motion.span key="m" className="st-meta" {...pop}><IconCheck width={12} height={12} /> Replied in 8s</motion.span>}
      </AnimatePresence>
    </div>
  )
}

function OwnerDemo() {
  const [ref, s] = useLoop(4, [900, 1300, 1400, 2600])
  return (
    <div className="st-demo st-zoom" ref={ref}>
      <motion.div className="st-row" animate={s >= 2 ? { borderColor: 'var(--c)' } : {}}>
        <i>A</i><div><b>Aakash</b><small>Delivery enquiry · Madurai</small></div>
        <AnimatePresence>{s >= 1 && <motion.em key="n" className="st-tag" {...pop}>New lead</motion.em>}</AnimatePresence>
      </motion.div>
      <div className="st-team">
        {['A', 'K', 'S'].map((x, i) => (
          <motion.span key={x} className={`st-mem ${s >= 2 && i === 0 ? 'on' : ''}`} animate={s === 1 ? { y: [0, -4, 0] } : { y: 0 }} transition={{ delay: i * 0.12, duration: 0.4 }}>{x === 'A' ? 'Ar' : x}</motion.span>
        ))}
        <small>{s >= 2 ? '' : 'Finding the right person…'}</small>
      </div>
      <AnimatePresence>
        {s >= 2 && <motion.div key="as" className="st-assign" {...pop}><i>Ar</i>Assigned to <b>Arun</b>{s >= 3 && <motion.span className="st-ok" {...pop}>✓</motion.span>}</motion.div>}
      </AnimatePresence>
    </div>
  )
}

function FollowDemo() {
  const [ref, s] = useLoop(5, [900, 1100, 1100, 1300, 2600])
  return (
    <div className="st-demo st-zoom" ref={ref}>
      <div className="st-row">
        <motion.span className="st-cal" animate={s === 1 ? { rotate: [0, -8, 8, 0], scale: [1, 1.12, 1] } : {}} transition={{ duration: 0.6 }}><small>SAT</small><b>14</b></motion.span>
        <div><b>Reminder for Aakash</b><small>{s >= 2 ? 'Sending · 6:00 PM' : 'Scheduled · 6:00 PM'}</small></div>
      </div>
      <div className="st-prog"><motion.i animate={{ width: s >= 2 ? '100%' : '0%' }} transition={{ duration: s >= 2 ? 1 : 0 }} /></div>
      <AnimatePresence>
        {s >= 3 && <motion.div key="b" className="st-b out st-sm" {...pop}>Hi Aakash, your delivery reaches tomorrow 🚚<small>6:00 PM <span className={s >= 4 ? 'read' : ''}>✓✓</span></small></motion.div>}
      </AnimatePresence>
    </div>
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
            <motion.article key={p.key} className={`st-card st-${p.key}`}
              initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-60px' }}
              transition={{ delay: i * 0.12, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}>
              <span className="st-ico"><p.icon width={20} height={20} /></span>
              <h3>{p.title}</h3>
              <p>{p.text}</p>
              <p.Demo />
            </motion.article>
          ))}
        </div>
      </div>
    </section>
  )
}
