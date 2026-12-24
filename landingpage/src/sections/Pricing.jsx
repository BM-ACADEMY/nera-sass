import './offers.css'
import { motion } from 'framer-motion'
import { IconCheck } from '../components/Icons'
import { rupees, usePlans } from '../lib/plans'

const titles = { whatsapp: 'AI WhatsApp', complete: 'Getnera Complete', desk: 'Getnera Desk' }
// The launch offer below was approved for these prices only: it hides itself
// when staff change one of them. These numbers are never shown.
const approved = { whatsapp: 1999, complete: 3999, desk: 799 }
const ease = [0.22, 1, 0.36, 1]
// Shown without a price while the price list is not there.
const NAMES = [{ code: 'desk' }, { code: 'whatsapp' }, { code: 'complete' }]

export default function Pricing({ onPlan }) {
  const { plans: listed, failed } = usePlans()
  const plans = listed.length ? listed : NAMES
  const showOffer = Object.entries(approved).every(([code, price]) => plans.some(p => p.code === code && p.price_inr === price && p.billing_cycle === 'monthly'))

  return (
    <section id="pricing" className="pricing">
      <div className="wrap">
        <motion.div className="section-head" initial={false} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.5 }} transition={{ duration: 0.8, ease }}>
          <p className="eyebrow"><span className="dot" /> Pricing</p>
          <h2>Try Getnera free for <em>7 days.</em> No card needed.</h2>
          <p className="pricing-sub">Get Complete features with 50 AI replies for the entire trial. Your trial ends automatically.</p>
        </motion.div>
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
              <h3>{titles[p.code] || p.name}</h3>
              <p className="price-desc">{p.description}</p>
              <p className="price-amount">{p.price_inr
                ? <><strong>{rupees(p.price_inr)}</strong> <span>/ {p.billing_cycle === 'yearly' ? 'year' : 'month'} + GST</span></>
                : <span>{failed ? 'Ask us for the price' : 'Loading price'}</span>}</p>
              {showOffer && p.code === 'whatsapp' && <p className="launch-terms">Launch prices, first 50 customers, 6 months prepaid: WhatsApp ₹1,499 a month plus GST.</p>}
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
