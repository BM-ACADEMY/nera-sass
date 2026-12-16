import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { IconUser, IconCloud, IconSpark, IconLayers, IconTeam, IconCheck } from '../components/Icons'

const STEPS = [
  {
    icon: IconUser,
    label: 'Customer',
    short: 'Customer',
    title: 'A customer messages your number',
    text: 'They use the WhatsApp they already have. No app to install, no form to fill.',
    log: [
      ['in', '+91 98xxx xx021', '"Is the Sunday 11 AM slot free?"'],
      ['meta', 'type', 'text · 10:41:07'],
    ],
  },
  {
    icon: IconCloud,
    label: 'WhatsApp Cloud API',
    short: 'Meta API',
    title: 'Meta delivers it to Getnera',
    text: 'Your official WhatsApp Business number runs on Meta’s platform. Every message reaches Getnera by secure webhook within seconds.',
    log: [
      ['post', 'POST', '/webhooks/whatsapp'],
      ['ok', '200 OK', 'messages.received · signature verified'],
    ],
  },
  {
    icon: IconSpark,
    label: 'Getnera AI',
    short: 'AI',
    title: 'AI drafts a reply from your own information',
    text: 'It reads your price list and FAQs, answers the common questions instantly, and hands over to a person when it should.',
    log: [
      ['ai', 'ai.reply', 'source: Price list › Cleaning'],
      ['ok', 'sent', '“Yes, 11 AM is free. Shall I book it?”'],
    ],
  },
  {
    icon: IconLayers,
    label: 'Lead CRM',
    short: 'CRM',
    title: 'The enquiry becomes a lead',
    text: 'Each conversation is linked to a lead with a status, an owner and a full history, so nothing slips through.',
    log: [
      ['crm', 'lead.upsert', 'Priya S · status: Interested'],
      ['crm', 'assign', 'owner: Arun (front desk)'],
    ],
  },
  {
    icon: IconTeam,
    label: 'Team & follow-up',
    short: 'Team',
    title: 'Your team and reminders take it from there',
    text: 'The right person picks up from the shared inbox, and Meta-approved templates handle confirmations and reminders for customers who opted in.',
    log: [
      ['tpl', 'template.schedule', 'appointment_reminder · Sat 18:00'],
      ['ok', 'status', 'Interested → Booked'],
    ],
  },
]

const V = { initial: { opacity: 0, y: 14, scale: 0.98 }, animate: { opacity: 1, y: 0, scale: 1 }, exit: { opacity: 0, y: -10 }, transition: { duration: 0.4, ease: [0.22, 1, 0.36, 1] } }
const later = (d) => ({ initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0, transition: { delay: d, duration: 0.35 } } })

function Typed({ delay, dots, children }) {
  const [show, setShow] = useState(false)
  useEffect(() => { const t = setTimeout(() => setShow(true), delay); return () => clearTimeout(t) }, [delay])
  return (
    <AnimatePresence mode="wait">
      {show
        ? <motion.div key="m" className={`fv2-wrap ${dots}`} initial={{ opacity: 0, y: 10, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 300, damping: 24 }}>{children}</motion.div>
        : <motion.div key="d" className={`fv2-dots ${dots}`} exit={{ opacity: 0 }}><i /><i /><i /></motion.div>}
    </AnimatePresence>
  )
}

const sp = (d = 0) => ({ initial: { opacity: 0, y: 12, scale: 0.96 }, animate: { opacity: 1, y: 0, scale: 1 }, transition: { delay: d, type: 'spring', stiffness: 260, damping: 24 } })

function Phone({ children, tilt }) {
  return (
    <div className={`il-phone ${tilt ? 'tilt' : ''}`}>
      <div className="il-ph-top"><span className="il-ph-av">P</span><div><b>Priya S</b><small>online</small></div></div>
      <div className="il-ph-chat">{children}</div>
      <div className="il-ph-input"><span>Message</span><i><svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true"><path d="M3.4 20.4 21 12 3.4 3.6 3.4 10l12.6 2-12.6 2z" /></svg></i></div>
    </div>
  )
}

function StepVisual({ i }) {
  if (i === 0) return (
    <motion.div className="il il-0" {...V}>
      <Phone>
        <motion.div className="il-msg in" {...sp(0.2)}>Hi 👋<small>10:40</small></motion.div>
        <Typed delay={900} dots="in"><div className="il-msg in">Is the Sunday 11 AM slot free?<small>10:41</small></div></Typed>
      </Phone>
      <motion.div className="il-float il-f1" {...sp(1.3)}><span className="il-dot" />New message · your business number</motion.div>
    </motion.div>
  )
  if (i === 1) return (
    <motion.div className="il il-1" {...V}>
      <svg className="il-path" viewBox="0 0 400 200" aria-hidden="true">
        <defs>
          <linearGradient id="ilg" x1="0" x2="1"><stop offset="0" stopColor="#25d366" /><stop offset="1" stopColor="#c6f36b" /></linearGradient>
        </defs>
        <path id="ilp" d="M70 100 C 150 20, 250 180, 330 100" />
        <path className="il-flowline" d="M70 100 C 150 20, 250 180, 330 100" />
        {[0].map((b) => (
          <g key={b} className="il-pkt">
            <rect x="-11" y="-8" width="22" height="16" rx="5" />
            <path d="M-5 -1h10M-5 3h6" />
            <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.08;0.9;1" dur="3.2s" repeatCount="indefinite" />
            <animateMotion dur="3.2s" begin={`${b}s`} repeatCount="indefinite" rotate="auto" keyPoints="0;1" keyTimes="0;1" calcMode="spline" keySplines="0.45 0 0.25 1"><mpath href="#ilp" /></animateMotion>
          </g>
        ))}
      </svg>
      <motion.div className="il-node" {...sp(0.1)}><span className="il-node-ico wa"><svg viewBox="0 0 24 24" width="26" height="26"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5 13.6c-.2.6-1.2 1.2-1.7 1.2-.5.1-1 .2-3.3-.7-2.8-1.1-4.6-4-4.7-4.2-.1-.2-1.1-1.5-1.1-2.8 0-1.3.7-2 1-2.3.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 2c.1.2.1.4 0 .5l-.4.6-.4.4c-.1.1-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.3 2.4 1.5.3.1.5.1.6-.1l.9-1c.2-.3.4-.2.6-.1l1.9.9c.3.1.5.2.5.3.1.2.1.6-.1 1.2Z"/></svg></span><b>WhatsApp</b><small>Meta Cloud API</small></motion.div>
      <motion.div className="il-node on" {...sp(0.3)}><i className="il-ripple" /><i className="il-ripple r2" /><i className="il-ripple r3" /><span className="il-node-ico"><IconLayers width={26} height={26} /></span><b>Getnera</b><small>Webhook</small></motion.div>
      <motion.div className="il-float il-f2" {...sp(0.9)}><IconCheck width={14} height={14} /> Received in 0.4s · verified</motion.div>
      <motion.div className="il-log" {...sp(0.6)} aria-hidden="true">
        <div className="il-log-roll">
          {[...Array(2)].flatMap((_, r) => [
            ['POST', '/webhook', '200', '38ms'], ['msg', 'Priya S · text', 'ok', '41ms'], ['POST', '/webhook', '200', '35ms'], ['status', 'delivered ✓✓', 'ok', '29ms'], ['POST', '/webhook', '200', '44ms'],
          ].map((l, k) => <span key={`${r}-${k}`}><b>{l[0]}</b> {l[1]} <em>{l[2]}</em> <small>{l[3]}</small></span>))}
        </div>
      </motion.div>
    </motion.div>
  )
  if (i === 2) return (
    <motion.div className="il il-2" {...V}>
      <motion.div className="il-doc" {...sp(0.1)}>
        <small>📄 Price list</small>
        <span>Consultation <b>₹300</b></span>
        <motion.span className="hit" initial={{ backgroundColor: 'rgba(198,243,107,0)' }} animate={{ backgroundColor: 'rgba(198,243,107,0.22)' }} transition={{ delay: 0.6 }}>Teeth cleaning <b>₹800</b></motion.span>
        <span>Sunday <b>10 AM – 2 PM</b></span>
      </motion.div>
      <Phone>
        <div className="il-msg in">Is the Sunday 11 AM slot free?<small>10:41</small></div>
        <Typed delay={1200} dots="out"><div className="il-msg out"><em>✦ AI reply</em>Yes, 11 AM is free 😊 Cleaning is ₹800. Shall I book it?<small>10:41 ✓✓</small></div></Typed>
      </Phone>
    </motion.div>
  )
  if (i === 3) return (
    <motion.div className="il il-3" {...V}>
      {[['New', []], ['Interested', ['P']], ['Booked', []]].map(([col, items], c) => (
        <motion.div key={col} className={`il-col ${c === 1 ? 'on' : ''}`} {...sp(0.1 + c * 0.1)}>
          <small>{col}</small>
          {c === 0 && <div className="il-lead ghost"><span className="il-ph-av">K</span><div><b>Karthik</b><small>Price enquiry</small></div></div>}
          {c === 1 && (
            <motion.div className="il-lead" initial={{ opacity: 0, x: -60, rotate: -4 }} animate={{ opacity: 1, x: 0, rotate: 0 }} transition={{ delay: 0.6, type: 'spring', stiffness: 200, damping: 20 }}>
              <span className="il-ph-av">P</span><div><b>Priya S</b><small>Teeth cleaning · Sun</small></div>
              <motion.em {...sp(1.2)}>Owner · Arun</motion.em>
            </motion.div>
          )}
          {c === 2 && <div className="il-lead ghost"><span className="il-ph-av">M</span><div><b>Meena</b><small>Root canal</small></div></div>}
        </motion.div>
      ))}
    </motion.div>
  )
  return (
    <motion.div className="il il-4" {...V}>
      <motion.div className="il-team" {...sp(0.1)}>
        <small>Shared inbox</small>
        {[['A', 'Arun', 'Front desk', true], ['K', 'Kavya', 'Doctor'], ['S', 'Siva', 'Billing']].map(([x, n, r, on]) => (
          <div key={n} className={`il-mem ${on ? 'on' : ''}`}><span className="il-ph-av">{x}</span><div><b>{n}</b><small>{r}</small></div>{on && <motion.em {...sp(0.5)}>Picked up</motion.em>}</div>
        ))}
      </motion.div>
      <motion.div className="il-notif" initial={{ opacity: 0, y: -30 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.9, type: 'spring', stiffness: 220, damping: 18 }}>
        <span className="il-node-ico wa sm">✓</span><div><b>Reminder sent · Sat 6:00 PM</b><small>“Hi Priya, see you tomorrow at 11 AM.”</small></div>
      </motion.div>
      <motion.div className="il-status" {...sp(1.4)}><span className="fv2-pill dim">Interested</span>→<span className="fv2-pill">Booked ✓</span></motion.div>
    </motion.div>
  )
}

const STEP_MS = 5000

// The step scenes are drawn for a 505 x 360 box; scale them to whatever room the card has.
function FitStage({ children }) {
  const ref = useRef(null)
  const [fit, setFit] = useState({ s: 1, w: 505 })
  useEffect(() => {
    const el = ref.current; if (!el) return
    const ro = new ResizeObserver(([e]) => {
      const { width, height } = e.contentRect
      const w = width >= 505 ? 505 : Math.max(340, width)
      setFit({ w, s: Math.min(width / w, height / 360, 1.2) })
    })
    ro.observe(el); return () => ro.disconnect()
  }, [])
  return (
    <div className="flow2-stage" ref={ref}>
      <div className="flow2-fit" style={{ width: fit.w, transform: `translate(-50%, -50%) scale(${fit.s})` }}>{children}</div>
    </div>
  )
}

export default function IntegrationFlow() {
  const [active, setActive] = useState(0)
  const [paused, setPaused] = useState(false)
  useEffect(() => {
    if (paused) return
    const t = setTimeout(() => setActive((a) => (a + 1) % STEPS.length), STEP_MS)
    return () => clearTimeout(t)
  }, [active, paused])

  return (
    <section id="flow" className="flow2">
      <div className="wrap flow2-grid">
        <div className="flow2-left">
          <p className="eyebrow"><span className="dot" /> How a message moves</p>
          <h2>From “Hi” to a booked customer, <span className="flow2-hl">in one flow.</span></h2>
          <p className="flow2-sub">Follow a single WhatsApp message through Getnera.</p>

          <div className="flow2-stack">
          {/* invisible copies, one per open step: the stack takes the tallest height so the page below never moves */}
          {STEPS.map((_, g) => (
            <div key={`ghost-${g}`} className="flow2-list flow2-ghost" aria-hidden="true">
              {STEPS.map((st, i) => (
                <div key={st.label} className={`flow2-item ${i === g ? 'on' : ''}`}>
                  <span className="flow2-ico" /><em className="flow2-num">0{i + 1}</em>
                  <span className="flow2-txt"><b>{st.title}</b>{i === g && <span className="flow2-desc">{st.text}</span>}</span>
                </div>
              ))}
            </div>
          ))}
          <div className="flow2-list" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
            {STEPS.map((st, i) => {
              const Icon = st.icon
              const on = i === active
              return (
                <button key={st.label} type="button" className={`flow2-item ${on ? 'on' : ''}`} onClick={() => setActive(i)}>
                  <span className="flow2-ico">{on && <i className="flow2-ping" />}<Icon width={20} height={20} /></span>
                  <em className="flow2-num">0{i + 1}</em>
                  <span className="flow2-txt">
                    <b>{st.title}</b>
                    <AnimatePresence initial={false}>
                      {on && (
                        <motion.span className="flow2-desc" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}>
                          {st.text}
                        </motion.span>
                      )}
                    </AnimatePresence>
                  </span>
                  {on && <i key={`bar-${active}`} className={`flow2-bar ${paused ? 'paused' : ''}`} style={{ animationDuration: `${STEP_MS}ms` }} />}
                </button>
              )
            })}
          </div>
          </div>

          <div className="flow2-cta">
            <a className="btn btn-green" href="https://app.getnera.in/login">Get started →</a>
            <a className="flow2-link" href="#features">See all features</a>
          </div>
        </div>

        <div className="flow2-card">
          <div className="flow2-segs">
            {STEPS.map((st, i) => (
              <span key={st.label}>{i < active && <i className="full" />}{i === active && <i key={`s-${active}`} className={`run ${paused ? 'paused' : ''}`} style={{ animationDuration: `${STEP_MS}ms` }} />}</span>
            ))}
          </div>
          <span className="flow2-tag">Step {active + 1} · {STEPS[active].label}</span>
          <FitStage><AnimatePresence mode="wait"><StepVisual key={active} i={active} /></AnimatePresence></FitStage>
          <div className="flow2-checks">
            {STEPS.map((st, i) => (
              <span key={st.label} className={i <= active ? 'ok' : ''}><i>{i <= active && <motion.span key={`t${i}`} initial={{ scale: 0, rotate: -45 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 500, damping: 18, delay: i === active ? 0.6 : 0 }}><IconCheck width={12} height={12} /></motion.span>}</i>{st.short === 'AI' ? 'AI reply' : st.label}</span>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
