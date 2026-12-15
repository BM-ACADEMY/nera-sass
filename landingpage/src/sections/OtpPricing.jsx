export default function OtpPricing({ onPlan }) {
  return (
    <section id="otp-pricing" aria-labelledby="otp-pricing-title">
      <div className="wrap">
        <div className="otp-offer">
          <div>
            <p className="eyebrow"><span className="dot" /> OTP service pricing</p>
            <h2 id="otp-pricing-title">WhatsApp OTP Starter</h2>
            <p>WhatsApp OTP from <strong className="otp-rate">Rs 299</strong> plus GST per month for 10,000 messages (Meta's own per-message fee is paid to Meta).</p>
            <strong>First month free for the first 20 waitlist businesses on OTP Starter only.</strong>
          </div>
          <a className="btn btn-primary" href="#contact" onClick={() => onPlan('otp')}>Join the waitlist</a>
        </div>
      </div>
    </section>
  )
}
