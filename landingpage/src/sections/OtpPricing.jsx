const plans = [
  { name: 'Starter', messages: '10,000', price: '299', free: true },
  { name: 'Growth', messages: '30,000', price: '799' },
  { name: 'Scale', messages: '1,00,000', price: '1,999', popular: true },
]

export default function OtpPricing({ onPlan }) {
  return (
    <section id="otp-pricing" aria-labelledby="otp-pricing-title">
      <div className="wrap">
        <div className="otpp">
          <header className="otpp-head">
            <p className="eyebrow"><span className="dot" /> Messaging API</p>
            <h2 id="otp-pricing-title">WhatsApp OTP pricing</h2>
            <p>WhatsApp OTP from Rs 299 plus GST per month for 10,000 messages (Meta's own per-message fee is paid to Meta).</p>
          </header>

          <div className="otpp-grid" role="list" aria-label="WhatsApp Messaging API monthly plans">
            {plans.map((p) => (
              <article key={p.name} className={`otpp-card ${p.popular ? 'feat' : ''}`} role="listitem">
                {p.popular && <span className="otpp-badge">Most popular</span>}
                {p.free && <span className="otpp-free">First month free*</span>}
                <h3>{p.name}</h3>
                <p className="otpp-price">₹{p.price}<small>/ month + GST</small></p>
                <p className="otpp-msgs"><b>{p.messages}</b> messages a month</p>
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
