const plans = [
  ['Starter', '10,000', '299'],
  ['Growth', '30,000', '799'],
  ['Scale', '1,00,000', '1,999'],
]

export default function OtpPricing({ onPlan }) {
  return (
    <section id="otp-pricing" aria-labelledby="otp-pricing-title">
      <div className="wrap">
        <div className="otp-offer otp-tier-panel">
          <header>
            <p className="eyebrow"><span className="dot" /> Messaging API</p>
            <h2 id="otp-pricing-title">WhatsApp OTP pricing</h2>
            <p>WhatsApp OTP from Rs 299 plus GST per month for 10,000 messages (Meta's own per-message fee is paid to Meta).</p>
          </header>
          <table aria-label="WhatsApp Messaging API monthly plans">
            <thead><tr><th scope="col">Plan</th><th scope="col">Messages / month</th><th scope="col">Monthly price + GST</th></tr></thead>
            <tbody>{plans.map(([name, messages, price]) => (
              <tr key={name}><th scope="row">{name}</th><td>{messages}</td><td>₹{price}</td></tr>
            ))}</tbody>
          </table>
          <footer><strong>First month free for the first 20 waitlist businesses on OTP Starter only.</strong>
            <a className="btn btn-primary" href="#contact" onClick={() => onPlan('otp')}>Join the waitlist</a>
          </footer>
        </div>
      </div>
    </section>
  )
}
