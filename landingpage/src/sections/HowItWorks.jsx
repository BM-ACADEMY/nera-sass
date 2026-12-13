import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { gsap, useGSAP } from '../lib/gsap'
import { IconLink, IconBook, IconTeam, IconBell } from '../components/Icons'

// Small looping scenes for each step. Pure CSS keyframes, so they run smooth.
function ConnectArt() {
  return (
    <div className="hw-art hw-connect" aria-hidden="true">
      <span className="hw-fb">f <b>Continue with Facebook</b></span>
      <span className="hw-wire"><i /></span>
      <span className="hw-num"><em className="hw-wa">●</em> +91 98XXX XX210<small className="hw-ok">Connected ✓</small></span>
      <div className="hw-checks">
        <span><i>✓</i> Business verified by Meta</span>
        <span><i>✓</i> Webhook connected</span>
        <span><i>✓</i> Display name approved</span>
      </div>
    </div>
  )
}
function BrainArt() {
  return (
    <div className="hw-art hw-brain" aria-hidden="true">
      <div className="hw-doc"><b>Price list.pdf</b><i /><i /><i className="s" /><i /><span className="hw-scan" /></div>
      <div className="hw-chips"><span>₹499 combo</span><span>Free delivery</span><span>Open 9 to 9</span></div>
      <div className="hw-qa">
        <span className="q">Combo price enna?</span>
        <span className="a"><em>✦ AI · from Price list.pdf</em>₹499 combo, free delivery 🚚</span>
      </div>
    </div>
  )
}
function TeamArt() {
  return (
    <div className="hw-art hw-team" aria-hidden="true">
      <span className="hw-hub">Inbox</span>
      {['Ar', 'Ka', 'Sa', 'Di'].map((x, i) => <span key={x} className={`hw-av a${i}`}>{x}</span>)}
      <span className="hw-invite">+ Invite</span>
    </div>
  )
}
// A real chat: each automated message goes out, ticks go grey then blue, the customer answers.
const FOLLOW = [
  { me: true, t: 'Booking confirmed for Sat 11 AM ✅', tag: 'booking_confirmed', time: 'Thu 4:02 PM' },
  { me: true, t: 'Reminder: see you tomorrow at 11 AM 🦷', tag: 'appointment_reminder', time: 'Fri 6:00 PM' },
  { me: false, t: 'Thank you! Will be there 👍', time: 'Fri 6:03 PM' },
  { me: true, t: 'Thanks for visiting 🙏 Rate us?', tag: 'feedback_request', time: 'Sat 1:00 PM' },
]
function FollowArt() {
  const [s, setS] = useState(0)
  useEffect(() => {
    const t = setTimeout(() => setS((x) => (x + 1) % 14), s === 13 ? 2200 : 700)
    return () => clearTimeout(t)
  }, [s])
  // each message: appears, sent ✓, delivered ✓✓, read (blue) — 3 ticks of 700ms
  const shown = Math.min(FOLLOW.length, Math.floor(s / 3) + 1)
  const tick = (k) => { const age = s - k * 3; return age >= 2 ? 'read' : age >= 1 ? 'dlv' : 'sent' }
  return (
    <div className="hw-art hw-follow hw-chat" aria-hidden="true">
      <div className="hw-chat-h"><i>P</i><div><b>Priya S</b><small>{s % 3 === 0 && FOLLOW[shown - 1]?.me ? 'Getnera sending…' : 'online'}</small></div><span className="hw-auto">Auto</span></div>
      <div className="hw-chat-body">
        <AnimatePresence initial={false}>
          {FOLLOW.slice(0, shown).map((m, k) => (
            <motion.div key={k} layout className={`hw-b ${m.me ? 'me' : 'them'}`} initial={{ opacity: 0, y: 18, scale: 0.94 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0 }} transition={{ type: 'spring', stiffness: 320, damping: 26 }}>
              {m.tag && <em>⚡ {m.tag}</em>}
              {m.t}
              <small>{m.time}{m.me && <span className={`tk ${tick(k)}`}>{tick(k) === 'sent' ? '✓' : '✓✓'}</span>}</small>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  )
}
const ART = [ConnectArt, BrainArt, TeamArt, FollowArt]

const CHIPS = [['Facebook sign-in', 'Official Cloud API'], ['Price list', 'FAQs'], ['Shared inbox', 'Roles'], ['Templates', 'Reminders']]

const STEPS = [
  { icon: IconLink, title: 'Connect your WhatsApp Business number', text: 'Sign in with Facebook and link your official number through Meta. Your customers keep messaging the number they already know.' },
  { icon: IconBook, title: 'Add your price list and FAQs', text: 'Getnera uses your own information to answer common questions, so replies sound like your business.' },
  { icon: IconTeam, title: 'Invite your team', text: 'Everyone works from one shared inbox. Assign conversations and leads to the right person.' },
  { icon: IconBell, title: 'Follow up automatically', text: 'Send approved templates for confirmations and reminders to customers who opted in, on time, every time.' },
]

export default function HowItWorks() {
  const root = useRef(null)
  const [active, setActive] = useState(0)

  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      // Desktop: pin the section; scrolling moves through the four steps.
      mm.add('(min-width: 900px)', () => {
        gsap.timeline({
          scrollTrigger: {
            trigger: root.current,
            start: 'top top',
            end: () => `+=${window.innerHeight * 2.4}`,
            pin: true,
            scrub: true,
            invalidateOnRefresh: true,
            onUpdate: (st) => setActive(Math.min(STEPS.length - 1, Math.floor(st.progress * STEPS.length))),
          },
        })
      })
      return () => mm.revert()
    },
    { scope: root },
  )

  const st = STEPS[active]
  const Art = ART[active]
  const ease = [0.22, 1, 0.36, 1]

  return (
    <section className="how how2" ref={root} aria-labelledby="how-title">
      <div className="wrap how2-wrap">
        <div className="how2-head">
          <p className="eyebrow"><span className="dot" /> Getting started</p>
          <h2 id="how-title">Live in an afternoon, <em>not a quarter</em>.</h2>
        </div>

        {/* Desktop: one step at a time, driven by scroll */}
        <div className="how2-grid">
          <div className="how2-left">
            <div className="how2-dots" aria-hidden="true">
              {STEPS.map((_, i) => <i key={i} className={i === active ? 'on' : i < active ? 'done' : ''} />)}
            </div>
            <AnimatePresence mode="wait">
              <motion.div key={active} className="how2-copy" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -24 }} transition={{ duration: 0.45, ease }}>
                <p className="how2-kicker"><span>{active + 1}</span> Step {active + 1} of {STEPS.length}</p>
                <h3>{st.title}</h3>
                <p className="how2-text">{st.text}</p>
                <div className="how2-chips">{CHIPS[active].map((c) => <span key={c}>{c}</span>)}</div>
              </motion.div>
            </AnimatePresence>
            <a className="btn btn-green how2-cta" href="#contact">Join the waitlist →</a>
          </div>
          <div className="how2-card">
            <div className="how2-bar">{STEPS.map((_, i) => <i key={i} className={i <= active ? 'on' : ''} />)}</div>
            <AnimatePresence mode="wait">
              <motion.div key={active} className="how2-stage" initial={{ opacity: 0, scale: 0.94, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96, y: -16 }} transition={{ duration: 0.5, ease }}>
                <Art />
              </motion.div>
            </AnimatePresence>
          </div>
        </div>

        {/* Mobile: all four, stacked */}
        <div className="how2-list">
          {STEPS.map(({ title, text }, i) => { const A = ART[i]; return (
            <motion.article key={title} className="how2-item" initial={{ opacity: 0, y: 40 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.3 }} transition={{ duration: 0.6, ease }}>
              <p className="how2-kicker"><span>{i + 1}</span> Step {i + 1}</p>
              <h3>{title}</h3>
              <p className="how2-text">{text}</p>
              <div className="how2-card sm"><div className="how2-stage"><A /></div></div>
            </motion.article>
          ) })}
        </div>
      </div>
    </section>
  )
}
