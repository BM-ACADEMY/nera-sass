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
    <div className="hw-art hw-follow hw-chat wa" aria-hidden="true">
      <div className="wa-h">
        <svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M20 11H7.8l5.6-5.6L12 4l-8 8 8 8 1.4-1.4L7.8 13H20z" /></svg>
        <i>SD</i>
        <div><b>Smile Dental <span className="wa-v">✓</span></b><small>{s % 3 === 0 && FOLLOW[shown - 1]?.me ? 'typing…' : 'Business account'}</small></div>
        <svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M17 10.5V7a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-3.5l4 4v-11z" /></svg>
        <svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M6.6 10.8a15 15 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1z" /></svg>
        <svg viewBox="0 0 24 24" width="18" height="18"><circle cx="12" cy="5" r="2" fill="currentColor" /><circle cx="12" cy="12" r="2" fill="currentColor" /><circle cx="12" cy="19" r="2" fill="currentColor" /></svg>
      </div>
      <div className="wa-body">
        <span className="wa-day">Today</span>
        <AnimatePresence initial={false}>
          {FOLLOW.slice(0, shown).map((m, k) => (
            <motion.div key={k} layout className={`wa-b ${m.me ? 'in' : 'out'}`} initial={{ opacity: 0, y: 18, scale: 0.94 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0 }} transition={{ type: 'spring', stiffness: 320, damping: 26 }}>
              {m.t}
              <small>{m.time.split(' ').slice(1).join(' ')}{!m.me && <span className="tk read">✓✓</span>}</small>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      <div className="wa-in">
        <span className="wa-field">☺<em>Message</em>📎</span>
        <span className="wa-mic"><svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-2.1A7 7 0 0 0 19 12z" /></svg></span>
      </div>
    </div>
  )
}

const ART = [ConnectArt, BrainArt, TeamArt, FollowArt]
// Where the camera leans in on each step's phone screen (transform-origin).
const FOCUS = ['50% 45%', '50% 70%', '50% 50%', '50% 85%']

// Phone mockup with a slow camera push-in and pull-out.
function PhoneCam({ i, children }) {
  return (
    <div className="ph-scene">
      <motion.div className="ph-cam" style={{ transformOrigin: FOCUS[i] }}
        animate={{ scale: [1, 1, 1.32, 1.32, 1], rotate: [0, 0, -1.5, -1.5, 0] }}
        transition={{ duration: 7, times: [0, 0.18, 0.38, 0.78, 1], ease: [0.65, 0, 0.35, 1], repeat: Infinity }}>
        <div className="ph">
          <span className="ph-island" />
          <div className="ph-screen">{children}</div>
        </div>
      </motion.div>
    </div>
  )
}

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
                <PhoneCam i={active}><Art /></PhoneCam>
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
              <div className="how2-card sm"><div className="how2-stage"><PhoneCam i={i}><A /></PhoneCam></div></div>
            </motion.article>
          ) })}
        </div>
      </div>
    </section>
  )
}
