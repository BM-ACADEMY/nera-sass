import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { IconCheck } from '../components/Icons'

const ease = [0.22, 1, 0.36, 1]
const API = 'https://api.getnera.in/api/public/plans'

// Shown in the prerendered page and whenever the API cannot be reached.
// The live list from the API replaces it after the page loads, so a price
// changed in the admin panel shows here without a new deploy.
const FALLBACK = [
  { code: 'desk', name: 'Desk', description: 'Inbox and lead desk for one person.', price_inr: 799, gst_rate_percent: 18, billing_cycle: 'monthly', features: ['Shared inbox', 'Leads and follow-ups', '200 AI replies a month'] },
  { code: 'whatsapp', name: 'WhatsApp', description: 'WhatsApp campaigns, templates and the AI Brain.', price_inr: 1999, gst_rate_percent: 18, billing_cycle: 'monthly', features: ['Everything in Desk', 'WhatsApp campaigns and templates', 'AI Brain', '1,000 AI replies a month', '2 seats'] },
  { code: 'complete', name: 'Complete', description: 'The whole platform for a growing team.', price_inr: 3999, gst_rate_percent: 18, billing_cycle: 'monthly', features: ['Everything in WhatsApp', '3,000 AI replies a month', '5 seats', '2 WhatsApp numbers', 'Reports and calendar'] },
]

const inr = (n) => `₹${Number(n).toLocaleString('en-IN')}`
const cycle = (c) => (c === 'yearly' ? 'year' : 'month')

export default function Pricing() {
  const [plans, setPlans] = useState(FALLBACK)

  useEffect(() => {
    let alive = true
    fetch(API)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (alive && Array.isArray(d?.plans) && d.plans.length) setPlans(d.plans) })
      .catch(() => {})
    return () => { alive = false }
  }, [])

  // The middle plan is highlighted when there are three.
  const featured = plans.length === 3 ? 1 : -1

  return (
    <section id="pricing" className="pricing">
      <div className="wrap">
        <motion.div className="section-head" initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.5 }} transition={{ duration: 0.8, ease }}>
          <p className="eyebrow"><span className="dot" /> Pricing</p>
          <h2>Simple plans, <em>billed monthly</em>.</h2>
          <p className="pricing-sub">Prices are per workspace and exclude GST. WhatsApp message charges are billed by Meta directly, with no markup from us.</p>
        </motion.div>
        <div className="price-grid">
          {plans.map((p, i) => (
            <motion.article
              key={p.code}
              className={`price-card${i === featured ? ' price-featured' : ''}`}
              initial={{ opacity: 0, y: 50 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.8, delay: i * 0.1, ease }}
            >
              {i === featured && <span className="price-badge">Most popular</span>}
              <h3>{p.name}</h3>
              <p className="price-desc">{p.description}</p>
              <p className="price-amount">
                <strong>{inr(p.price_inr)}</strong>
                <span>/ {cycle(p.billing_cycle)} + {p.gst_rate_percent ?? 18}% GST</span>
              </p>
              <ul className="price-features">
                {(p.features || []).map((f) => (
                  <li key={f}><IconCheck width={16} height={16} /> {f}</li>
                ))}
              </ul>
              <a className={`btn ${i === featured ? 'btn-primary' : 'btn-ghost'}`} href="#contact">Join the waitlist</a>
            </motion.article>
          ))}
        </div>
      </div>
    </section>
  )
}
