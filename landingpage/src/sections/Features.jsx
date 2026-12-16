import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { IconInbox, IconSpark, IconTag, IconBell } from '../components/Icons'

const ease = [0.22, 1, 0.36, 1]
const spring = { type: 'spring', stiffness: 260, damping: 28 }

// Steps a counter while the element is on screen; pauses off screen.
function useLoop(steps, ms) {
  const ref = useRef(null)
  const [step, setStep] = useState(0)
  const [on, setOn] = useState(false)
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setOn(e.isIntersecting), { threshold: 0.35 })
    if (ref.current) io.observe(ref.current)
    return () => io.disconnect()
  }, [])
  useEffect(() => {
    if (!on) return
    const t = setTimeout(() => setStep((x) => (x + 1) % steps), Array.isArray(ms) ? ms[step] : ms)
    return () => clearTimeout(t)
  }, [on, step])
  return [ref, step]
}

const PEOPLE = [
  { i: 'RK', n: 'Rahul K', m: 'Price for 2BHK?', o: 'Arun', c: '#f97316' },
  { i: 'MS', n: 'Meena S', m: 'Can I come at 5?', o: 'Divya', c: '#3b82f6' },
  { i: 'JT', n: 'Joseph T', m: 'Thanks, received ✅', o: 'Arun', c: '#14b8a6' },
  { i: 'FA', n: 'Fathima A', m: 'Is the sofa in stock?', o: 'Kavya', c: '#a855f7' },
]

// New chats land on top and the list slides down, like a real inbox.
function InboxVisual() {
  const [ref, s] = useLoop(4, 2200)
  const order = [0, 1, 2, 3].map((k) => PEOPLE[(s + 4 - k) % 4]).slice(0, 3)
  return (
    <div className="fv fv2 fv-inbox" ref={ref}>
      <div className="fv-bar2"><b>Inbox</b><span className="fv-live"><i /> 3 agents online</span></div>
      <div className="fv-list">
        <AnimatePresence initial={false}>
          {order.map((p, k) => (
            <motion.div key={p.n} layout className={`fv-row ${k === 0 ? 'new' : ''}`} initial={{ opacity: 0, y: -24, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.96 }} transition={spring}>
              <span className="avatar sm" style={{ background: p.c }}>{p.i}</span>
              <span className="fv-row-text"><strong>{p.n}</strong><small>{p.m}</small></span>
              {k === 0 ? <span className="fv-unread">1</span> : <span className="fv-owner">{p.o}</span>}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  )
}

const ANSWER = 'Yes! Free delivery in Salem on orders above ₹500 🚚'

// Question in, AI drafts the answer word by word, agent taps send.
function AIVisual() {
  const [ref, s] = useLoop(5, [900, 1400, 1300, 900, 2400])
  const words = ANSWER.split(' ')
  return (
    <div className="fv fv2 fv-ai" ref={ref}>
      <motion.div className="fv-q" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ ease }}>Do you deliver to Salem?</motion.div>
      <AnimatePresence mode="wait">
        {s >= 1 && s <= 3 && (
          <motion.div key="draft" className="fv-suggest" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8, scale: 0.97 }} transition={{ duration: 0.4, ease }}>
            <span className="bubble-ai"><IconSpark width={11} height={11} /> {s === 1 ? 'Drafting from your FAQs…' : 'Suggested from FAQs'}</span>
            <span className="fv-words">{words.map((w, k) => (
              <motion.span key={k} initial={{ opacity: 0, filter: 'blur(4px)' }} animate={{ opacity: 1, filter: 'blur(0px)' }} transition={{ delay: k * 0.07, duration: 0.3 }}>{w} </motion.span>
            ))}</span>
            <motion.span className={`fv-send ${s === 3 ? 'press' : ''}`} initial={{ opacity: 0 }} animate={{ opacity: s >= 2 ? 1 : 0 }}>Send ➤</motion.span>
          </motion.div>
        )}
        {s === 4 && (
          <motion.div key="sent" className="fv-sent" initial={{ opacity: 0, y: 10, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0 }} transition={spring}>
            {ANSWER}<small>10:42 <b>✓✓</b></small>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

const COLS = ['New', 'Contacted', 'Follow-up', 'Won']

// One lead card walks across the board; column counts follow.
function LeadVisual() {
  const [ref, s] = useLoop(5, [1100, 1100, 1100, 1800, 600])
  const at = Math.min(s, 3)
  const base = [3, 2, 2, 1]
  return (
    <div className="fv fv2 fv-board" ref={ref}>
      {COLS.map((c, k) => (
        <div key={c} className={`fv-col ${k === at && s < 4 ? 'hot' : ''} ${k === 3 ? 'won' : ''}`}>
          <small>{c}<b>{base[k] + (k === at && s < 4 ? 1 : 0)}</b></small>
          <span className="fv-ghost" /><span className="fv-ghost short" />
          {k === at && s < 4 && (
            <motion.div layoutId="fv-lead" className="fv-card" transition={spring}>
              <span className="avatar xs" style={{ background: '#f97316' }}>RK</span>
              <span><b>Rahul K</b><small>2BHK · ₹48L</small></span>
              {k === 3 && <motion.em initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 14 }}>🎉</motion.em>}
            </motion.div>
          )}
        </div>
      ))}
    </div>
  )
}

const FILLS = [['Aakash', 'Sat 14 Dec', '6:00 PM'], ['Priya', 'Mon 16 Dec', '11:30 AM']]

// Template goes In review → Approved, then variables fill in and it sends.
function TemplateVisual() {
  const [ref, s] = useLoop(6, [1000, 1100, 1300, 1300, 1300, 900])
  const f = FILLS[s >= 4 ? 1 : 0]
  const filled = s >= 2
  const v = (k) => (
    <AnimatePresence mode="wait">
      <motion.span key={filled ? f[k] : `v${k}`} className={`fv-var ${filled ? 'on' : ''}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.25, delay: k * 0.08 }}>
        {filled ? f[k] : `{{${k + 1}}}`}
      </motion.span>
    </AnimatePresence>
  )
  return (
    <div className="fv fv2 fv-tpl" ref={ref}>
      <div className="fv-tpl-head">
        <code>appointment_reminder</code>
        <AnimatePresence mode="wait">
          <motion.span key={s >= 1 ? 'a' : 'r'} className={`pill ${s >= 1 ? 'pill-green' : 'pill-wait'}`} initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.6 }} transition={{ type: 'spring', stiffness: 420, damping: 18 }}>
            {s >= 1 ? '✓ Approved' : 'In review'}
          </motion.span>
        </AnimatePresence>
      </div>
      <p>Hi {v(0)}, a reminder of your visit on {v(1)} at {v(2)}. Reply STOP to opt out.</p>
      <div className="fv-sendrow">
        <div className="fv-prog"><motion.i animate={{ scaleX: s >= 3 ? 1 : 0 }} transition={{ duration: s >= 3 ? 0.9 : 0.2, ease }} /></div>
        <span>{s >= 3 ? <><b>{s >= 4 ? 2 : 1}</b> sent today ✓✓</> : 'Ready to send'}</span>
      </div>
    </div>
  )
}

const FEATURES = [
  { icon: IconInbox, title: 'Shared WhatsApp inbox', text: 'Your whole team works from one official WhatsApp Business number, with every conversation in one place.', visual: InboxVisual },
  { icon: IconSpark, title: 'AI-assisted replies', text: 'Answer common questions instantly from your own price list and FAQs, and hand over to a person when needed.', visual: AIVisual },
  { icon: IconTag, title: 'Lead tracking', text: 'Every enquiry becomes a lead with a status, an owner and a history, so nothing slips through.', visual: LeadVisual },
  { icon: IconBell, title: 'Approved templates and reminders', text: 'Send Meta-approved message templates for confirmations, reminders and follow-ups to customers who have opted in.', visual: TemplateVisual },
]

function spotlight(e) {
  const r = e.currentTarget.getBoundingClientRect()
  e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`)
  e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`)
}

export default function Features() {
  return (
    <section id="features" className="features">
      <div className="wrap">
        <motion.div className="section-head" initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.5 }} transition={{ duration: 0.8, ease }}>
          <p className="eyebrow"><span className="dot" /> Features</p>
          <h2>Everything your team needs to <em>sell on WhatsApp</em>.</h2>
        </motion.div>
        <div className="feature-grid">
          {FEATURES.map(({ icon: Icon, title, text, visual: Visual }, i) => (
            <motion.article
              key={title}
              className={`feature-card fc-${i}`}
              onPointerMove={spotlight}
              initial={{ opacity: 0, y: 60 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.8, delay: (i % 2) * 0.12, ease }}
            >
              <Visual />
              <div className="feature-body">
                <span className="feature-icon"><Icon /></span>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
            </motion.article>
          ))}
        </div>
      </div>
    </section>
  )
}
