import { motion } from 'framer-motion'
import { IconMail, IconPhone } from '../components/Icons'
import WaitlistForm from './WaitlistForm'

const ease = [0.22, 1, 0.36, 1]

export default function Contact({ plan, onPlan }) {
  return (
    <section id="contact" className="contact">
      <div className="wrap">
        <motion.div
          className="contact-card"
          initial={{ opacity: 0, y: 80, scale: 0.96 }}
          whileInView={{ opacity: 1, y: 0, scale: 1 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 1, ease }}
        >
          <div className="contact-glow" aria-hidden="true" />
          <div className="ct-float" aria-hidden="true">
            <span className="b1">Hi, is this available? 👋</span>
            <span className="b2">Booked for Saturday ✅</span>
            <span className="b3">✦ AI replied in 6s</span>
            <span className="b4">New lead · Priya</span>
          </div>
          <p className="eyebrow eyebrow-dark"><span className="dot" /> Join the waitlist</p>
          <h2>Ready to answer every <em>enquiry</em>?</h2>
          <p className="contact-lead">Getnera opens to new businesses soon. Leave your details and we will set it up on your own WhatsApp number with you.</p>
          <WaitlistForm plan={plan} onPlan={onPlan} />
          <div className="contact-links">
            <a href="mailto:support@getnera.in"><IconMail width={18} height={18} /> support@getnera.in</a>
            <a href="tel:+919403892971"><IconPhone width={18} height={18} /> +91 94038 92971</a>
          </div>
        </motion.div>
      </div>
    </section>
  )
}
