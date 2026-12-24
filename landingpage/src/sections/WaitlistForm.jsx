import { useEffect, useState } from 'react'
import { IconArrow } from '../components/Icons'
import { getUtmParams, trackEvent } from '../lib/tracking'

// #515: until Meta approves the Messaging API, businesses join a waitlist.
// The opt-in tick-box is required; the wording below is also stored by the API.
const API = 'https://api.getnera.in/api/public/waitlist'
const SOURCES = [
  ['', 'How did you hear about Getnera?'],
  ['google', 'Google search'],
  ['instagram', 'Instagram'],
  ['facebook', 'Facebook'],
  ['whatsapp', 'WhatsApp'],
  ['friend', 'A friend or another business'],
  ['event', 'An event'],
  ['other', 'Other'],
]
const EMPTY = { name: '', business: '', phone: '', email: '', source: '', source_detail: '', opt_in: false, website: '' }

export default function WaitlistForm({ plan, onPlan }) {
  const [form, setForm] = useState(EMPTY)
  const [state, setState] = useState({ status: 'idle', error: '', fields: {} })
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))

  useEffect(() => {
    const utm = getUtmParams()
    const src = String(utm.utm_source || '').toLowerCase()
    const known = ['google', 'instagram', 'facebook', 'whatsapp']
    if (known.includes(src)) {
      setForm((f) => (f.source ? f : { ...f, source: src, source_detail: f.source_detail || utm.utm_campaign || '' }))
    }
  }, [])

  async function submit(e) {
    e.preventDefault()
    setState({ status: 'sending', error: '', fields: {} })
    try {
      const r = await fetch(API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, plan, utm: getUtmParams() }),
      })
      const j = await r.json().catch(() => ({}))
      if (r.ok) {
        trackEvent('Lead', { content_name: 'getnera_waitlist', status: j.already ? 'existing' : 'new' })
        return setState({ status: 'done', error: '', fields: {}, already: j.already })
      }
      setState({ status: 'idle', error: j.error || 'Could not save. Please try again.', fields: j.fields || {} })
    } catch {
      setState({ status: 'idle', error: 'No connection. Please try again.', fields: {} })
    }
  }

  if (state.status === 'done') {
    return (
      <div className="wl-done" role="status">
        <strong>{state.already ? 'You are already on the list.' : 'Thank you, you are on the list.'}</strong>
        <span>We will contact you on WhatsApp as soon as Getnera opens for new businesses.</span>
      </div>
    )
  }

  const err = (k) => state.fields[k] && <small className="wl-err">{state.fields[k]}</small>
  return (
    <form className="wl-form" onSubmit={submit} noValidate>
      <label>Which waitlist would you like to join?
        <select value={plan} onChange={e => onPlan(e.target.value)}>
          <option value="general">Getnera business plans</option>
          <option value="otp">WhatsApp OTP Starter</option>
        </select>
      </label>
      <div className="wl-grid">
        <label>Your name<input value={form.name} onChange={set('name')} autoComplete="name" required />{err('name')}</label>
        <label>Business name<input value={form.business} onChange={set('business')} autoComplete="organization" required />{err('business')}</label>
        <label>WhatsApp number<input value={form.phone} onChange={set('phone')} inputMode="tel" autoComplete="tel" placeholder="98765 43210" required />{err('phone')}</label>
        <label>Email (optional)<input value={form.email} onChange={set('email')} type="email" autoComplete="email" />{err('email')}</label>
        <label>How did you hear about us?
          <select value={form.source} onChange={set('source')} required>
            {SOURCES.map(([v, l]) => <option key={v} value={v} disabled={!v}>{l}</option>)}
          </select>{err('source')}
        </label>
        <label>Anything else? (optional)<input value={form.source_detail} onChange={set('source_detail')} placeholder="e.g. which reel, who told you" /></label>
      </div>
      <input className="wl-hp" tabIndex={-1} autoComplete="off" value={form.website} onChange={set('website')} aria-hidden="true" />
      <label className="wl-check">
        <input type="checkbox" checked={form.opt_in} onChange={set('opt_in')} required />
        <span>I agree that Getnera (Afra Ventures) may contact me on WhatsApp, phone and email about Getnera.</span>
      </label>
      {err('opt_in')}
      {state.error && <p className="wl-err" role="alert">{state.error}</p>}
      <button className="btn btn-primary btn-lg" type="submit" disabled={state.status === 'sending'}>
        {state.status === 'sending' ? 'Joining…' : 'Join the waitlist'} <IconArrow width={20} height={20} />
      </button>
    </form>
  )
}
