import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'

const QA = [
  ['Is this the official WhatsApp Business Platform?', 'Yes. Getnera connects to your number through Meta’s official WhatsApp Cloud API. There is no unofficial app or phone that has to stay switched on, and your number stays yours.'],
  ['Can I use the number my customers already know?', 'Yes, in most cases. We help you connect your existing business number to the WhatsApp Business Platform during setup, and tell you up front what changes for that number.'],
  ['What does WhatsApp messaging cost?', 'Meta charges for some message types, such as marketing and utility templates sent outside a 24-hour chat window. Meta bills you directly and we add no markup. Replying to a customer who messaged you is free within 24 hours.'],
  ['Will the AI reply to everything on its own?', 'Only if you want it to. The AI answers from the information you give it, and hands the chat to a person when it is unsure or the customer asks for one. You can switch it off any time.'],
  ['Can I send offers to all my customers?', 'You can send campaigns with templates that Meta has approved, to customers who have agreed to hear from you. This keeps your number in good standing with WhatsApp.'],
  ['How long does setup take?', 'Most businesses are ready the same day: connect your number with Facebook sign-in, add your price list and FAQs, and invite your team. We set it up with you on a call.'],
]

export default function Faq() {
  const [open, setOpen] = useState(0)
  return (
    <section id="faq" className="faq">
      <div className="wrap faq-grid">
        <div>
          <p className="eyebrow"><span className="dot" /> Questions</p>
          <h2>Good to know <em>before you start</em>.</h2>
          <p className="faq-sub">Something else on your mind? Write to <a href="mailto:support@getnera.in">support@getnera.in</a>.</p>
        </div>
        <div className="faq-list">
          {QA.map(([q, a], i) => (
            <div key={q} className={`faq-item ${open === i ? 'on' : ''}`}>
              <button type="button" onClick={() => setOpen(open === i ? -1 : i)} aria-expanded={open === i}>
                <em className="faq-n">0{i + 1}</em><span>{q}</span><i aria-hidden="true">+</i>
              </button>
              <AnimatePresence initial={false}>
                {open === i && (
                  <motion.div className="faq-a" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}>
                    <p>{a}</p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
