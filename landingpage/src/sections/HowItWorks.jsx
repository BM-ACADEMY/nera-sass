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

const WA_PATH = 'M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5 13.6c-.2.6-1.2 1.2-1.7 1.2-.5.1-1 .2-3.3-.7-2.8-1.1-4.6-4-4.7-4.2-.1-.2-1.1-1.5-1.1-2.8 0-1.3.7-2 1-2.3.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 2c.1.2.1.4 0 .5l-.4.6-.4.4c-.1.1-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.3 2.4 1.5.3.1.5.1.6-.1l.9-1c.2-.3.4-.2.6-.1l1.9.9c.3.1.5.2.5.3.1.2.1.6-.1 1.2Z'
const WaIcon = ({ size = 22 }) => (<svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true"><path fill="currentColor" d={WA_PATH} /></svg>)
const FbIcon = ({ size = 20 }) => (<svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#1877F2" /><path fill="#fff" d="M13.4 19.5v-6.1h2l.3-2.4h-2.3V9.5c0-.7.2-1.2 1.2-1.2h1.2V6.2a17 17 0 0 0-1.8-.1c-1.8 0-3 1.1-3 3.1V11H9v2.4h2v6.1z" /></svg>)
const PdfIcon = () => (<svg viewBox="0 0 24 30" width="20" height="25" aria-hidden="true"><path fill="#fff" stroke="#d6dbd8" d="M2 1h14l6 6v21a1 1 0 0 1-1 1H2a1 1 0 0 1-1-1V2a1 1 0 0 1 1-1z" /><path fill="#e2e8e4" d="M16 1v5a1 1 0 0 0 1 1h5" /><rect x="3" y="17" width="18" height="8" rx="2" fill="#e5484d" /><text x="12" y="23.2" textAnchor="middle" fontSize="5.6" fontWeight="800" fill="#fff" fontFamily="Arial">PDF</text></svg>)

// Screens below copy the real app.getnera.in pages (WhatsApp Number, AI Brain, Team, Templates).
function Page({ title, children }) {
  return (
    <div className="ap2">
      <div className="ap2-top"><span className="ap2-brand"><img className="ap2-logo" src="/logo-mark.png" alt="" /><strong>Getnera</strong></span><span className="ap2-menu">☰</span></div>
      <div className="ap2-title">{title}</div>
      {children}
    </div>
  )
}

// 1. WhatsApp Number: empty state, Connect WhatsApp, Meta sign-up, then the connected page.
function ConnectArt() {
  const s = useSeq(5, [1300, 1300, 1300, 1400, 2600])
  return (
    <Page title="WhatsApp Number">
      <AnimatePresence mode="wait">
        {s < 4 ? (
          <motion.div key="empty" className="ap2-body center" exit={{ opacity: 0 }}>
            <span className="ap2-bigico"><WaIcon size={26} /></span>
            <b>No WhatsApp number connected yet</b>
            <small>Once it is connected you can chat with customers, send templates and run campaigns from here.</small>
            <span className={`ap2-btn ${s === 0 ? 'press' : ''}`}>Connect WhatsApp</span>
          </motion.div>
        ) : (
          <motion.div key="done" className="ap2-body" {...pop}>
            <div className="ap2-card"><small>Your business</small><b>+91 98XXX XX210</b><span className="ap2-pill ok">Verified</span></div>
            <div className="ap2-stats"><span><b>12</b><small>Approved templates</small></span><span><b>2</b><small>In review</small></span><span><b>0</b><small>Rejected</small></span></div>
            <div className="ap2-card"><small>Quick actions</small><span className="ap2-link">Open WhatsApp Chat</span><span className="ap2-link">Manage templates</span></div>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {s >= 1 && s <= 3 && (
          <motion.div key="m" className="ap2-sheet" {...sheet}>
            <i className="ap2-grab" />
            <b className="ap2-meta"><FbIcon /> WhatsApp Business</b>
            <small>{s === 1 ? 'Log in with Facebook to continue' : s === 2 ? 'Choose your business and number' : 'Verify the number'}</small>
            {s >= 2 && ['+91 98XXX XX210', '+91 90XXX XX455'].map((n, k) => (
              <motion.div key={n} className={`ap2-row ${k === 0 ? 'on' : ''}`} {...pop}><span className="ap2-wa"><WaIcon size={14} /></span>{n}{k === 0 && <em>✓</em>}</motion.div>
            ))}
            <span className={`ap2-btn full ${s === 3 ? 'press' : ''}`}>{s === 1 ? 'Continue' : s === 2 ? 'Next' : 'Finish'}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </Page>
  )
}

// 2. AI Brain: Add knowledge, upload the price list, then Test your AI.
function BrainArt() {
  const s = useSeq(6, [1200, 1300, 1300, 1200, 1500, 2400])
  return (
    <Page title="AI Brain">
      <div className="ap2-body">
        <div className="ap2-card"><small>Your business</small><b>Smile Dental</b><small>Warm and professional · Book an appointment</small></div>
        <div className="ap2-card">
          <div className="ap2-row2"><b>What the AI knows</b><span className={`ap2-mini ${s === 0 ? 'press' : ''}`}>Add knowledge</span></div>
          {s >= 2 ? (
            <motion.div className="ap2-file on" {...pop}><PdfIcon /><div><b>Price list.pdf</b><small>{s === 2 ? 'Reading the file…' : 'File added'}</small></div>{s === 2 ? <i className="ap2-spin" /> : <em>✓</em>}</motion.div>
          ) : <small>Nothing yet. Add your opening hours, location, prices and booking process.</small>}
        </div>
      </div>
      <AnimatePresence>
        {s === 1 && (
          <motion.div key="u" className="ap2-sheet" {...sheet}>
            <i className="ap2-grab" /><b>Add knowledge</b>
            <div className="ap2-row"><span>Type</span><small>Price list</small></div>
            <span className="ap2-btn full press">Upload PDF or text</span>
          </motion.div>
        )}
        {s >= 4 && (
          <motion.div key="t" className="ap2-sheet chat" {...sheet}>
            <i className="ap2-grab" /><small className="ap2-label">Test your AI</small>
            <motion.span className="wa-b out" {...pop}>What are your timings?</motion.span>
            {s === 4 ? <motion.span className="wa-b in" {...pop}>Typing…</motion.span>
              : <motion.span className="wa-b in" {...pop}>We are open 9 AM to 8 PM, Monday to Saturday 😊 Shall I book a slot?</motion.span>}
          </motion.div>
        )}
      </AnimatePresence>
    </Page>
  )
}

// 3. Team: Add a person, pick a role and sections, invitation sent.
function TeamArt() {
  const s = useSeq(5, [1200, 1400, 1400, 1300, 2400])
  const people = [['Aakash', 'Owner', 'Active'], ['Kavya', 'Admin', 'Active']]
  return (
    <Page title="Team">
      <div className="ap2-body">
        <div className="ap2-row2"><b>People</b><span className={`ap2-mini ${s === 0 ? 'press' : ''}`}>Add a person</span></div>
        {people.map(([n, r, st]) => <div key={n} className="ap2-chat"><i>{n[0]}</i><div><b>{n}</b><small>{r}</small></div><em className="ap2-pill ok">{st}</em></div>)}
        {s >= 4 && <motion.div className="ap2-chat hl" {...pop}><i>A</i><div><b>Arun</b><small>Staff</small></div><em className="ap2-pill wait">Not joined yet</em></motion.div>}
      </div>
      <AnimatePresence>
        {s >= 1 && s <= 3 && (
          <motion.div key="a" className="ap2-sheet" {...sheet}>
            <i className="ap2-grab" /><b>Add a person</b>
            <div className="ap2-field"><small>Name</small>Arun</div>
            <div className="ap2-field"><small>Role</small>{s >= 2 ? 'Staff' : 'Choose a role'}</div>
            {s >= 2 && <motion.div className="ap2-field" {...pop}><small>What can they open?</small>WhatsApp Chat · Leads</motion.div>}
            {s >= 3 && <motion.div className="ap2-row on" {...pop}>Send an invitation email<em>✓</em></motion.div>}
          </motion.div>
        )}
      </AnimatePresence>
    </Page>
  )
}

const TAGS = [['Connect WhatsApp', 'Meta sign-up', 'Verified'], ['Your business', 'Add knowledge', 'Test your AI'], ['Add a person', 'Pick a role', 'Choose sections'], ['Approved templates', 'Reminders', 'Campaigns']]
const RESULT = [['Number verified', 'Templates sync from Meta'], ['AI is answering', 'From what you added'], ['Invitation sent', 'Staff open only their sections'], ['Sent on time', 'Only to customers who opted in']]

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
        <span className="wa-field">
          <svg viewBox="0 0 24 24" width="18" height="18"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.8" /><circle cx="9" cy="10" r="1.2" fill="currentColor" /><circle cx="15" cy="10" r="1.2" fill="currentColor" /><path d="M8.2 14a4.5 4.5 0 0 0 7.6 0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
          <em>Message</em>
          <svg viewBox="0 0 24 24" width="17" height="17"><path d="M16.5 6.5 8.6 14.4a2 2 0 0 0 2.8 2.8l8-8a4 4 0 0 0-5.6-5.6l-8.2 8.2a6 6 0 0 0 8.5 8.5l6.4-6.4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" transform="rotate(45 12 12)" /></svg>
          <svg viewBox="0 0 24 24" width="17" height="17"><path d="M4 8h3l1.5-2h7L17 8h3v11H4z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /><circle cx="12" cy="13" r="3.2" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>
        </span>
        <span className="wa-mic"><svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-2.1A7 7 0 0 0 19 12z" /></svg></span>
      </div>
    </div>
  )
}

const ART = [ConnectArt, BrainArt, TeamArt, FollowArt]
// Where the camera leans in on each step's phone screen (transform-origin).
const FOCUS = ['50% 60%', '50% 60%', '50% 60%', '50% 75%']

// Phone mockup with a slow camera push-in and pull-out.
function PhoneCam({ i, children }) {
  return (
    <div className="ph-scene">
      <motion.div className="ph-cam" style={{ transformOrigin: FOCUS[i] }}
        animate={{ scale: [1, 1, 1.14, 1.14, 1] }}
        transition={{ duration: 7, times: [0, 0.2, 0.42, 0.78, 1], ease: [0.65, 0, 0.35, 1], repeat: Infinity }}>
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

const CHIPS = [['Facebook sign-in', 'Official Cloud API'], ['Price list', 'FAQs'], ['Owner · Admin · Staff', 'Sections'], ['Templates', 'Reminders']]

const STEPS = [
  { icon: IconLink, title: 'Connect your WhatsApp Business number', text: 'Sign in with Facebook and link your official number through Meta. Your customers keep messaging the number they already know.' },
  { icon: IconBook, title: 'Add your price list and FAQs', text: 'Getnera uses your own information to answer common questions, so replies sound like your business.' },
  { icon: IconTeam, title: 'Invite your team', text: 'Add the people who answer customers, pick a role for each one and choose which sections they can open.' },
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
