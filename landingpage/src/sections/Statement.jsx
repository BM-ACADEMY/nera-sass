import { useRef } from 'react'
import { motion } from 'framer-motion'
import { gsap, useGSAP } from '../lib/gsap'
import { IconChat, IconUser, IconBell, IconCheck } from '../components/Icons'

const LINE = 'Your customers are already on WhatsApp. Getnera makes sure every one of them gets'

const PILLARS = [
  {
    key: 'reply', word: 'a reply', icon: IconChat, title: 'Every message gets a reply',
    text: 'AI answers the common questions in seconds, day or night.',
    demo: (
      <div className="st-demo">
        <div className="st-b in">Do you deliver to Madurai?</div>
        <motion.div className="st-b out" initial={{ opacity: 0, y: 8 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: 0.5 }}>Yes! Free delivery in 2 days 🚚</motion.div>
        <span className="st-meta"><IconCheck width={12} height={12} /> Replied in 8s</span>
      </div>
    ),
  },
  {
    key: 'owner', word: 'an owner', icon: IconUser, title: 'Every lead gets an owner',
    text: 'Each enquiry lands with the right person on your team.',
    demo: (
      <div className="st-demo">
        <div className="st-row"><i>M</i><div><b>Mohan Traders</b><small>10 steel racks</small></div></div>
        <motion.div className="st-assign" initial={{ opacity: 0, x: -10 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} transition={{ delay: 0.5 }}>
          <i>A</i>Assigned to <b>Arun</b>
        </motion.div>
      </div>
    ),
  },
  {
    key: 'follow', word: 'a follow-up', icon: IconBell, title: 'Every customer gets a follow-up',
    text: 'Reminders and updates go out on time, without anyone remembering.',
    demo: (
      <div className="st-demo">
        <div className="st-row"><span className="st-cal"><small>SAT</small><b>14</b></span><div><b>Appointment reminder</b><small>Scheduled · 6:00 PM</small></div></div>
        <motion.span className="st-meta" initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true }} transition={{ delay: 0.6 }}><IconCheck width={12} height={12} /> Sent · Read ✓✓</motion.span>
      </div>
    ),
  },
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
              {p.demo}
            </motion.article>
          ))}
        </div>
      </div>
    </section>
  )
}
