import './offers.css'
import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { IconCheck } from '../components/Icons'

// Preview only until the first-50 counter and launch clearance are verified.
const preview = import.meta.env.VITE_525_PREVIEW === 'true'
const titles = { whatsapp: 'AI WhatsApp', complete: 'Nera Complete', desk: 'Nera Desk' }
const approved = { whatsapp: 1999, complete: 3999, desk: 799 }
const ease = [0.22, 1, 0.36, 1]
const API = 'https://api.getnera.in/api/public/plans'

// Shown in the prerendered page and whenever the API cannot be reached.
// The live list from the API replaces it after the page loads, so a price
// changed in the admin panel shows here without a new deploy.
const FALLBACK = [
  { code: 'desk', name: 'Desk', description: 'Inbox and lead desk for one person.', price_inr: 799, gst_rate_percent: 18, billing_cycle: 'monthly', features: ['Shared inbox', 'Leads and follow-ups', '200 AI replies a month'] },
  { code: 'whatsapp', name: 'WhatsApp', description: 'WhatsApp campaigns, templates and the AI Brain.', price_inr: 1999, gst_rate_percent: 18, billing_cycle: 'monthly', features: ['Everything in Desk', 'WhatsApp campaigns and templates', 'AI Brain', '1,000 AI replies a month', '2 seats'] },
  { code: 'complete', name: 'Complete', description: 'The whole platform for a growing team.', price_inr: 3999, gst_rate_percent: 18, billing_cycle: 'monthly', features: ['Everything in WhatsApp', '3,000 AI replies a month', '5 seats', '2 WhatsApp numbers', 'Reports'] },
]


export default function Pricing({ onPlan }) {
  const [plans, setPlans] = useState(FALLBACK)

  useEffect(() => {
    let alive = true
    fetch(API)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (alive && Array.isArray(d?.plans) && d.plans.length) setPlans(d.plans) })
      .catch(() => {})
    return () => { alive = false }
  }, [])

  const showOffer = preview && Object.entries(approved).every(([code, price]) => plans.some(p => p.code === code && p.price_inr === price && p.billing_cycle === 'monthly'))

  return (
    <section id="pricing" className="pricing">
      <div className="wrap">
        <motion.div className="section-head" initial={false} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.5 }} transition={{ duration: 0.8, ease }}>
          <p className="eyebrow"><span className="dot" /> Pricing</p>
          <h2>Try Nera for <em>7 days.</em> No card needed.</h2>
          <p className="pricing-sub">Get Complete features with 50 AI replies for the entire trial. Your trial ends automatically.</p>
        </motion.div>
          <aside className="otp-offer" aria-label="WhatsApp OTP Starter waitlist">
            <div>
              <p className="eyebrow"><span className="dot" /> Waitlist only</p>
              <h3>WhatsApp OTP Starter</h3>
              <p>WhatsApp OTP from Rs 299 plus GST per month for 10,000 messages (Meta's own per-message fee is paid to Meta).</p>
              <strong>First month free for the first 20 waitlist businesses on OTP Starter only.</strong>
            </div>
            <a className="btn btn-primary" href="#contact" onClick={() => onPlan('otp')}>Join the waitlist</a>
          </aside>
        <div className="price-grid">
          {plans.map((p, i) => (
            <motion.article
              key={p.code}
              className={`price-card${p.code === 'whatsapp' ? ' price-featured' : ''}`}
              initial={false}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.8, delay: i * 0.1, ease }}
            >
              {p.code === 'whatsapp' && <span className="price-badge">{showOffer ? 'Launch offer' : 'Most popular'}</span>}
              <div className="plan-terms"><h3>{titles[p.code] || p.name}</h3> <strong>Rs {Number(p.price_inr).toLocaleString('en-IN')}</strong> plus GST per {p.billing_cycle === 'yearly' ? 'year' : 'month'}.</div>
              <p className="price-desc">{p.description}</p>
              {showOffer && p.code === 'whatsapp' && <p className="launch-terms">Launch offer: WhatsApp Rs 1,499 a month for 6 months for the first 50 businesses (normally Rs 1,999). WhatsApp OTP waitlist: first month free for the first 20. Prices plus GST.</p>}
              {showOffer && p.code === 'whatsapp' && <strong>Six months prepaid.</strong>}
              {p.code === 'complete' && <p className="plan-discount">Save 5% when you prepay for 3 months or 10% for 6 months.</p>}
              <ul className="price-features">
                {(p.features || []).filter(f => !/calendar/i.test(f)).map((f) => (
                  <li key={f}><IconCheck width={16} height={16} /> {f}</li>
                ))}
              </ul>
              <a className={`btn ${p.code === 'whatsapp' ? 'btn-primary' : 'btn-ghost'}`} href="#contact" onClick={() => onPlan('general')}>Join the waitlist</a>
            </motion.article>
          ))}
        </div>
      </div>
    </section>
  )
}
