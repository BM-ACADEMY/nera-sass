import { useState } from 'react'
import Layout from '../components/Layout'
import { IconArrow } from '../components/Icons'
import { getUtmParams, trackCustomEvent, trackEvent } from '../lib/tracking'

// #518: a visitor gets one real WhatsApp code on their own phone and types it
// back. One code per number per day, opt-in required, rate limited by the API.
// The opt-in wording below is also stored by the API with the time.
const API = 'https://api.getnera.in/api/public/otp-demo'

const links = [
  { href: '/', label: 'Home', minor: true },
  { href: 'https://app.getnera.in/login', label: 'Login' },
  { href: '/#contact', label: 'Join the waitlist', cta: true },
]

async function post(path, body) {
  try {
    const r = await fetch(`${API}/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const j = await r.json().catch(() => ({}))
    return { ok: r.ok, ...j }
  } catch {
    return { ok: false, error: 'No connection. Please try again.' }
  }
}

export default function OtpDemo() {
  const [phone, setPhone] = useState('')
  const [optIn, setOptIn] = useState(false)
  const [code, setCode] = useState('')
  const [hp, setHp] = useState('')
  const [step, setStep] = useState('phone') // phone | code | done
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sentTo, setSentTo] = useState('')

  async function send(e) {
    e.preventDefault()
    setError('')
    if (!optIn) return setError('Please tick the box to get the code.')
    setBusy(true)
    const r = await post('send', { phone, opt_in: optIn, website: hp, utm: getUtmParams() })
    setBusy(false)
    if (!r.ok) return setError(r.error || 'Could not send the code. Please try again.')
    trackCustomEvent('OTPDemoSent', { content_name: 'getnera_otp_demo_request' })
    setSentTo(r.sent_to || phone)
    setStep('code')
  }

  async function check(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    const r = await post('verify', { phone, code })
    setBusy(false)
    if (!r.ok) return setError(r.error || 'Could not check the code. Please try again.')
    trackEvent('CompleteRegistration', { content_name: 'getnera_otp_demo_verified' })
    setStep('done')
  }

  return (
    <Layout links={links}>
      <section className="otp-demo">
        <div className="otp-card">
          <p className="eyebrow">Live demo</p>
          <h1>Get a real <em>WhatsApp</em> code</h1>
          <p className="otp-lead">This is how Getnera sends one-time codes for your business. Enter your number, get the code on WhatsApp, and type it back.</p>

          {step === 'phone' && (
            <form className="wl-form" onSubmit={send} noValidate>
              <label>Your WhatsApp number
                <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" placeholder="98765 43210" required />
              </label>
              <input className="wl-hp" tabIndex={-1} autoComplete="off" value={hp} onChange={(e) => setHp(e.target.value)} aria-hidden="true" />
              <label className="wl-check">
                <input type="checkbox" checked={optIn} onChange={(e) => setOptIn(e.target.checked)} required />
                <span>I agree that Getnera (Afra Ventures) may send me one verification code on WhatsApp for this demo.</span>
              </label>
              {error && <p className="wl-err" role="alert">{error}</p>}
              <button className="btn btn-primary btn-lg" type="submit" disabled={busy}>
                {busy ? 'Sending…' : 'Send me the code'} <IconArrow width={20} height={20} />
              </button>
              <p className="otp-note">Indian numbers only. One code per number per day. We send nothing else.</p>
            </form>
          )}

          {step === 'code' && (
            <form className="wl-form" onSubmit={check} noValidate>
              <p className="otp-sent" role="status">Code sent to {sentTo} on WhatsApp. It works for 10 minutes.</p>
              <label>6-digit code
                <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" placeholder="123456" required />
              </label>
              {error && <p className="wl-err" role="alert">{error}</p>}
              <button className="btn btn-primary btn-lg" type="submit" disabled={busy || code.length !== 6}>
                {busy ? 'Checking…' : 'Check the code'} <IconArrow width={20} height={20} />
              </button>
            </form>
          )}

          {step === 'done' && (
            <div className="wl-done" role="status">
              <strong>Verified. That is the Getnera OTP.</strong>
              <span>Want this for your business? <a href="/#contact">Join the waitlist</a> and we will set it up with you.</span>
            </div>
          )}
        </div>
      </section>
    </Layout>
  )
}
