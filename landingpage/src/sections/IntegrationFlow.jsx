import { useEffect, useState } from 'react'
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

function StepVisual({ i }) {
  if (i === 0) return (
    <motion.div className="fv2" {...V}>
      <div className="fv2-head"><span className="fv2-av">P</span><div><b>Priya S</b><small>+91 98xxx xx021 · WhatsApp</small></div></div>
      <Typed delay={900} dots="in"><div className="fv2-bubble in">Is the Sunday 11 AM slot free?<small>10:41</small></div></Typed>
    </motion.div>
  )
  if (i === 1) return (
    <motion.div className="fv2 fv2-row" {...V}>
      <div className="fv2-box"><IconCloud /><b>Meta</b><small>Cloud API</small></div>
      <div className="fv2-wire"><motion.i initial={{ left: '0%' }} animate={{ left: '100%' }} transition={{ duration: 0.9, repeat: Infinity, ease: 'easeInOut' }} /></div>
      <div className="fv2-box on"><IconLayers /><b>Getnera</b><small>Webhook</small></div>
      <motion.span className="fv2-chip" {...later(0.5)}><IconCheck width={14} height={14} /> 200 OK · signature verified</motion.span>
    </motion.div>
  )
  if (i === 2) return (
    <motion.div className="fv2" {...V}>
      <span className="fv2-src"><IconSpark width={14} height={14} /> Reading: Price list › Cleaning</span>
      <Typed delay={1100} dots="out"><div className="fv2-bubble out"><em>AI reply</em>Yes, 11 AM is free. Shall I book it for you?<small>10:41 ✓✓</small></div></Typed>
    </motion.div>
  )
  if (i === 3) return (
    <motion.div className="fv2" {...V}>
      <div className="fv2-head"><span className="fv2-av">P</span><div><b>Priya S</b><small>New lead · from WhatsApp</small></div><motion.span className="fv2-pill" {...later(0.3)}>Interested</motion.span></div>
      <div className="fv2-kv"><small>Asked about</small><b>Teeth cleaning · Sunday</b></div>
      <motion.div className="fv2-kv" {...later(0.5)}><small>Owner</small><b>Arun (front desk)</b></motion.div>
    </motion.div>
  )
  return (
    <motion.div className="fv2" {...V}>
      <div className="fv2-tpl"><small>Template</small><b>appointment_reminder</b><span>Sat · 6:00 PM</span></div>
      <motion.div className="fv2-status" {...later(0.4)}><span className="fv2-pill dim">Interested</span>→<span className="fv2-pill">Booked ✓</span></motion.div>
    </motion.div>
  )
}

const STEP_MS = 5000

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

          <div className="flow2-list" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
            {STEPS.map((st, i) => {
              const Icon = st.icon
              const on = i === active
              return (
                <button key={st.label} type="button" className={`flow2-item ${on ? 'on' : ''}`} onClick={() => setActive(i)}>
                  <span className="flow2-ico">{on && <i className="flow2-ping" />}<Icon width={20} height={20} /></span>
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
          <div className="flow2-stage">
            <AnimatePresence mode="wait"><StepVisual key={active} i={active} /></AnimatePresence>
          </div>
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
