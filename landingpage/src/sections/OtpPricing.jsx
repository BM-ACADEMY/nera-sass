import { rupees, usePlans } from '../lib/plans'

// Shown without a price while the price list is not there.
const NAMES = [{ code: 'starter', name: 'Starter' }, { code: 'growth', name: 'Growth' }, { code: 'scale', name: 'Scale' }]
const count = (n) => Number(n).toLocaleString('en-IN')

export default function OtpPricing({ onPlan }) {
  const { apiPlans, failed } = usePlans()
  const plans = apiPlans.length ? apiPlans : NAMES
  const from = apiPlans.reduce((low, p) => (!low || p.price_inr < low.price_inr ? p : low), null)
  return (
    <section id="otp-pricing" aria-labelledby="otp-pricing-title">
      <div className="wrap">
        <div className="otpp">
          <header className="otpp-head">
            <p className="eyebrow"><span className="dot" /> Messaging API</p>
            <h2 id="otp-pricing-title">WhatsApp OTP pricing</h2>
            <p>WhatsApp OTP {from && `from ${rupees(from.price_inr)} plus GST per month for ${count(from.messages_month)} messages `}(Meta's own per-message fee is paid to Meta).</p>
          </header>

          <div className="otpp-grid" role="list" aria-label="WhatsApp Messaging API monthly plans">
            {plans.map((p) => (
              <article key={p.code} className={`otpp-card ${p.code === 'scale' ? 'feat' : ''}`} role="listitem">
                {p.code === 'scale' && <span className="otpp-badge">Most popular</span>}
                {p.code === 'starter' && <span className="otpp-free">First month free*</span>}
                <h3>{p.name}</h3>
                <p className="otpp-price">{p.price_inr ? <>{rupees(p.price_inr)}<small>/ month + GST</small></> : <small>{failed ? 'Ask us for the price' : 'Loading price'}</small>}</p>
                {p.messages_month && <p className="otpp-msgs"><b>{count(p.messages_month)}</b> messages a month</p>}
                <a className="btn" href="#contact" onClick={() => onPlan('otp')}>Join the waitlist</a>
              </article>
            ))}
          </div>

          <p className="otpp-foot">* First month free for the first 20 waitlist businesses on OTP Starter only.</p>
        </div>
      </div>
    </section>
  )
}
