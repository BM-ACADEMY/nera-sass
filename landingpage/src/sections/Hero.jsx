import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import AppPreview from './AppPreview'
import Magnetic from '../components/Magnetic'
import { IconArrow, IconChat, IconBell, IconTag, IconSpark, IconLayers, IconInbox, IconTeam, IconCheck } from '../components/Icons'

const ROT = ['sale.', 'booking.', 'happy customer.', 'repeat order.']

const ease = [0.22, 1, 0.36, 1]
const fade = (delay) => ({
  initial: { opacity: 0, y: 24 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.8, delay, ease } },
})

// Each question lights up the helper that answers it.
const AGENTS = [
  { key: 'reply', name: 'AI Reply', tag: 'Chat', Icon: IconChat },
  { key: 'leads', name: 'Leads', tag: 'Sort', Icon: IconTag },
  { key: 'template', name: 'Templates', tag: 'Create', Icon: IconInbox },
  { key: 'campaign', name: 'Campaigns', tag: 'Broadcast', Icon: IconBell },
]
const PROMPTS = [
  { text: 'Answer new enquiries in Tamil and English', agent: 'reply' },
  { text: 'Show me the hot leads from today', agent: 'leads' },
  { text: 'Create a reminder template for appointments', agent: 'template' },
  { text: 'Send the reminder to all hot leads now', agent: 'campaign' },
]

function useTyping() {
  const [i, setI] = useState(0)
  const [len, setLen] = useState(0)
  const full = PROMPTS[i].text
  useEffect(() => {
    const done = len >= full.length
    const t = setTimeout(() => {
      if (!done) setLen(len + 1)
      else { setLen(0); setI((i + 1) % PROMPTS.length) }
    }, done ? (PROMPTS[i].agent === 'reply' ? 7500 : 6500) : 25)
    return () => clearTimeout(t)
  }, [len, full, i])
  return { text: full.slice(0, len), agent: PROMPTS[i].agent, done: len >= full.length }
}


// The box measures the next word and eases to its width; words slide inside it.
function RotWord({ word }) {
  const measure = useRef({})
  const [w, setW] = useState(null)
  useLayoutEffect(() => {
    const fit = () => setW(measure.current[word]?.offsetWidth || null)
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [word])
  return (
    <span className="hc-rot2">
      <span className="hc-rot2-measure" aria-hidden="true">
        {ROT.map((x) => <span key={x} ref={(el) => { measure.current[x] = el }}>{x}</span>)}
      </span>
      <motion.span className="hc-rot2-box" animate={w ? { width: w } : {}} transition={{ duration: 0.5, ease }}>
        <AnimatePresence initial={false}>
          <motion.span key={word} className="hc-rot2-word"
            initial={{ y: '100%', opacity: 0 }} animate={{ y: '0%', opacity: 1 }} exit={{ y: '-100%', opacity: 0 }}
            transition={{ duration: 0.5, ease }}>{word}</motion.span>
        </AnimatePresence>
        <span className="hc-rot2-sizer">{word}</span>
      </motion.span>
    </span>
  )
}

export default function Hero() {
  const [rot, setRot] = useState(0)
  useEffect(() => { const t = setInterval(() => setRot((r) => (r + 1) % ROT.length), 2400); return () => clearInterval(t) }, [])
  const { text, agent, done } = useTyping()

  return (
    <section className="hero hero-center">
      <div className="hero-bg" aria-hidden="true">
        <span className="orb orb-a" />
        <span className="orb orb-b" />
        <span className="orb orb-c" />
      </div>
      <div className="hero-grid" aria-hidden="true" />

      <div className="wrap hc-inner">
        <motion.p className="hc-badge" {...fade(0.05)}>
          <span className="hc-new">New</span> AI replies on your business WhatsApp
        </motion.p>

        <motion.h1 className="hc-title" {...fade(0.15)}>
          Turn every WhatsApp chat
          <br /> into a{' '}
          <RotWord word={ROT[rot]} />
        </motion.h1>

        <motion.p className="hc-lead" {...fade(0.3)}>
          Getnera answers every enquiry, follows up on time and keeps your leads in one place,
          so your team closes more sales from WhatsApp, 24×7.
        </motion.p>

        <motion.div className="hc-actions" {...fade(0.45)}>
          <Magnetic>
            <a className="btn btn-green" href="https://app.getnera.in/login">
              Get started <IconArrow width={18} height={18} />
            </a>
          </Magnetic>
          <a className="btn btn-outline" href="#contact">Join the waitlist</a>
        </motion.div>

        <motion.ul className="hc-checks" {...fade(0.55)}>
          <li>Official WhatsApp Business Platform</li>
          <li>You pay Meta directly, no markup</li>
          <li>Made for Indian businesses</li>
        </motion.ul>

        <motion.div className="hc-ask-wrap" {...fade(0.7)}>
          <p className="hc-online"><span className="dot" /> Your AI team is online</p>
          <div className="hc-ask">
            <IconSpark width={18} height={18} className="hc-ask-ico" />
            <span className="hc-ask-text">{text}<i className="hc-caret" /></span>
            <span className="hc-send"><IconArrow width={18} height={18} /></span>
          </div>
          <svg className="hc-wires" viewBox="0 0 1000 60" preserveAspectRatio="none" aria-hidden="true">
            {AGENTS.map(({ key }, n) => {
              const x = 125 + n * 250
              const on = agent === key
              return (
                <path key={key} d={`M500 0 C500 38, ${x} 12, ${x} 60`}
                  className={on ? 'wire on' : 'wire'} vectorEffect="non-scaling-stroke" />
              )
            })}
          </svg>
          <div className="hc-agents">
            {AGENTS.map(({ key, name, tag, Icon }, n) => (
              <motion.div key={key} className={`hc-agent ${agent === key ? 'on' : ''}`}
                initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0, transition: { delay: 0.9 + n * 0.18, duration: 0.6, ease } }}>
                <span className="hc-agent-ico"><Icon width={18} height={18} /></span>
                <div>
                  <strong>{name}</strong>
                  <small>{tag}</small>
                </div>
              </motion.div>
            ))}
          </div>
        </motion.div>

        <motion.div
          className="hc-app"
          initial={{ opacity: 0, y: 60 }}
          animate={{ opacity: 1, y: 0, transition: { duration: 1, delay: 0.85, ease } }}
        >
          <AppPreview agent={agent} />
        </motion.div>
      </div>
    </section>
  )
}
