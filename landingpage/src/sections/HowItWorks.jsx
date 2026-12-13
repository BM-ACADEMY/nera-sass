import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { gsap, useGSAP } from '../lib/gsap'
import { IconLink, IconBook, IconTeam, IconBell } from '../components/Icons'

// Steps a counter every `ms` while mounted; loops.
function useSeq(n, ms) {
  const [s, setS] = useState(0)
  useEffect(() => { const t = setTimeout(() => setS((x) => (x + 1) % n), Array.isArray(ms) ? ms[s] : ms); return () => clearTimeout(t) }, [s])
  return s
}
const sheet = { initial: { y: '100%' }, animate: { y: 0 }, exit: { y: '100%' }, transition: { type: 'spring', stiffness: 260, damping: 30 } }
const pop = { initial: { opacity: 0, y: 10, scale: 0.95 }, animate: { opacity: 1, y: 0, scale: 1 }, exit: { opacity: 0 }, transition: { type: 'spring', stiffness: 320, damping: 26 } }

function AppHead({ title, sub, av = 'G', green }) {
  return (
    <div className={`ap2-h ${green ? 'g' : ''}`}><i>{av}</i><div><b>{title} {green && <span className="wa-v">✓</span>}</b><small>{sub}</small></div></div>
  )
}
function Done({ title, sub }) {
  return (
    <motion.div className="ap2-done" {...pop}>
      <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 400, damping: 14, delay: 0.1 }}>✓</motion.span>
      <b>{title}</b><small>{sub}</small>
    </motion.div>
  )
}

// 1. Connect: Connect button, Meta sheet, number picked, connected.
function ConnectArt() {
  const s = useSeq(5, [1100, 1300, 1300, 1300, 2200])
  return (
    <div className="ap2">
      <AppHead title="Getnera" sub="Set up your workspace" />
      <div className="ap2-body">
        <div className="ap2-card"><b>WhatsApp channel</b><small>Not connected yet</small>
          <span className={`ap2-btn ${s === 0 ? 'press' : ''}`}>Connect WhatsApp</span></div>
        <div className="ap2-card ghost"><b>Team</b><small>Invite later</small></div>
      </div>
      <AnimatePresence>
        {s >= 1 && s <= 3 && (
          <motion.div key="m" className="ap2-sheet" {...sheet}>
            <i className="ap2-grab" />
            <b className="ap2-meta"><span>f</span> Continue with Facebook</b>
            <small>Choose the number to connect</small>
            {['+91 98XXX XX210', '+91 90XXX XX455'].map((n, k) => (
              <div key={n} className={`ap2-row ${s >= 2 && k === 0 ? 'on' : ''}`}><span className="ap2-wa">●</span>{n}{s >= 2 && k === 0 && <em>✓</em>}</div>
            ))}
            {s === 3 && <motion.span className="ap2-btn full" {...pop}>Verify with OTP</motion.span>}
          </motion.div>
        )}
        {s === 4 && <motion.div key="d" className="ap2-sheet" {...sheet}><i className="ap2-grab" /><Done title="Number connected" sub="+91 98XXX XX210 is live on the Cloud API" /></motion.div>}
      </AnimatePresence>
    </div>
  )
}

// 2. Price list: upload sheet, learning, then the AI answers a customer.
function BrainArt() {
  const s = useSeq(5, [1200, 1400, 1200, 1500, 2200])
  return (
    <div className="ap2">
      <AppHead title="AI Brain" sub="What should the AI know?" />
      <div className="ap2-body">
        <div className={`ap2-file ${s >= 1 ? 'on' : ''}`}><span>📄</span><div><b>Price list.pdf</b><small>{s >= 2 ? '42 answers learned' : s === 1 ? 'Reading…' : 'Tap to upload'}</small></div>{s >= 1 && s < 2 && <i className="ap2-spin" />}{s >= 2 && <em>✓</em>}</div>
        <div className={`ap2-file ${s >= 2 ? 'on' : ''}`}><span>❓</span><div><b>FAQs</b><small>{s >= 2 ? '12 questions' : 'Add questions'}</small></div>{s >= 2 && <em>✓</em>}</div>
        {s >= 1 && <div className="ap2-prog"><motion.i initial={{ scaleX: 0 }} animate={{ scaleX: s >= 2 ? 1 : 0.6 }} transition={{ duration: 1.1 }} /></div>}
      </div>
      <AnimatePresence>
        {s >= 3 && (
          <motion.div key="c" className="ap2-sheet chat" {...sheet}>
            <i className="ap2-grab" />
            <small className="ap2-label">Test the AI</small>
            <motion.span className="wa-b out" {...pop}>Combo price enna?</motion.span>
            {s >= 4 && <motion.span className="wa-b in" {...pop}><em className="ap2-ai">✦ AI Agent</em>₹499 combo, free delivery 🚚</motion.span>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// 3. Team: invite sheet, teammates join, a chat gets assigned.
function TeamArt() {
  const s = useSeq(5, [1100, 1300, 1300, 1300, 2200])
  const team = [['Ar', 'Arun', 'Sales', '#f97316'], ['Ka', 'Kavya', 'Support', '#3b82f6'], ['Sa', 'Sam', 'Sales', '#a855f7']]
  return (
    <div className="ap2">
      <AppHead title="Shared inbox" sub="3 new chats" />
      <div className="ap2-body">
        {[['Priya S', 'Price for 2BHK?'], ['Ravi K', 'Open on Sunday?'], ['Meena', 'Can I come at 5?']].map(([n, m], k) => (
          <div key={n} className={`ap2-chat ${k === 0 && s >= 3 ? 'hl' : ''}`}><i>{n[0]}</i><div><b>{n}</b><small>{m}</small></div>{k === 0 && s >= 4 ? <em className="ap2-own">Arun</em> : <em className="ap2-un">1</em>}</div>
        ))}
      </div>
      <AnimatePresence>
        {s >= 1 && s <= 3 && (
          <motion.div key="t" className="ap2-sheet" {...sheet}>
            <i className="ap2-grab" />
            <b>{s === 3 ? 'Assign Priya S to' : 'Invite your team'}</b>
            {team.slice(0, s === 1 ? 1 : 3).map(([k2, n, r, c], k) => (
              <motion.div key={n} className={`ap2-row ${s === 3 && k === 0 ? 'on' : ''}`} {...pop}><span className="ap2-av" style={{ background: c }}>{k2}</span>{n}<small>{r}</small>{s === 3 && k === 0 && <em>✓</em>}</motion.div>
            ))}
          </motion.div>
        )}
        {s === 4 && <motion.div key="d" className="ap2-toast" {...pop}>Assigned to Arun ✓</motion.div>}
      </AnimatePresence>
    </div>
  )
}

const TAGS = [['Facebook sign-in', 'Pick your number', 'Verify by OTP'], ['Upload price list', 'Add FAQs', 'AI answers'], ['Invite team', 'Assign chats', 'Set roles'], ['Confirm', 'Remind', 'Ask feedback']]
const RESULT = [['Live in 10 min', 'Official Cloud API number'], ['42 answers learned', 'From your own price list'], ['4 teammates · 1 inbox', 'Every chat has an owner'], ['3 sent · 0 missed', 'Follow-ups on autopilot']]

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
        initial={{ rotateY: -18, rotateX: 8, y: 30, opacity: 0 }}
        animate={{ rotateY: [-14, -6, -14], rotateX: [6, 2, 6], y: [0, -10, 0], opacity: 1 }}
        transition={{ duration: 6, ease: 'easeInOut', repeat: Infinity, opacity: { duration: 0.5 } }}>
        <div className="ph">
          <i className="ph-btn ph-act" /><i className="ph-btn ph-vu" /><i className="ph-btn ph-vd" /><i className="ph-btn ph-pw" />
          <div className="ph-screen">
            <div className="ph-status"><b>9:41</b><span className="ph-island" /><span className="ph-sig"><i /><i /><i /><i /></span><span className="ph-bat"><i /></span></div>
            {children}
            <span className="ph-home" />
          </div>
          <span className="ph-glare" />
        </div>
      </motion.div>
      <div className="ph-tags">{TAGS[i].map((t, k) => (
        <motion.span key={t} initial={{ opacity: 0, x: -14 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.4 + k * 0.25, type: 'spring', stiffness: 300, damping: 24 }}>{t}</motion.span>
      ))}</div>
      <motion.div className="ph-result" initial={{ opacity: 0, y: 20, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ delay: 1.2, type: 'spring', stiffness: 220, damping: 22 }}>
        <span className="ph-r-ico">✓</span><div><b>{RESULT[i][0]}</b><small>{RESULT[i][1]}</small></div>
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
