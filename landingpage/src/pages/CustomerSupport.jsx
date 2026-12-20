import { useEffect, useRef, useState } from 'react'
import Layout from '../components/Layout'
import { IconArrow } from '../components/Icons'

// Opens a support ticket; the reply comes by email (server/routes/publicSupport.js,
// which checks the same rules again).
const API = `${import.meta.env.VITE_API_URL || 'https://api.getnera.in'}/api/public/support`

const links = [
  { href: '/', label: 'Home', minor: true },
  { href: 'https://app.getnera.in/login', label: 'Login' },
  { href: '/#contact', label: 'Join the waitlist', cta: true },
]
const TOPICS = ["Can't log in", 'Billing / payment', 'WhatsApp connection', 'Templates / campaigns', 'Sales / pricing question', 'Other']
const FILE_TYPES = ['image/png', 'image/jpeg', 'application/pdf']
const MAX_BYTES = 5 * 1024 * 1024
const ORDER = ['name', 'email', 'phone', 'business', 'is_customer', 'topic', 'description', 'screenshot', 'consent']
const EMPTY = { name: '', email: '', phone: '+91 ', business: '', is_customer: '', topic: '', description: '', consent: false, website: '' }

function check(form, file) {
  const errors = {}
  const name = form.name.trim()
  const digits = form.phone.replace(/\D/g, '')
  const text = form.description.trim()
  if (name.length < 2 || name.length > 80) errors.name = 'Enter your full name (2 to 80 characters).'
  if (!/^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]+$/.test(form.email.trim())) errors.email = 'Enter a valid email so we can reply.'
  if (digits && digits !== '91' && (digits.length < 10 || digits.length > 15)) errors.phone = 'Check the phone number, or leave it empty.'
  if (!form.is_customer) errors.is_customer = 'Choose Yes or No.'
  if (!form.topic) errors.topic = 'Choose what you need help with.'
  if (text.length < 20 || text.length > 2000) errors.description = 'Describe the problem in 20 to 2000 characters.'
  if (file && !FILE_TYPES.includes(file.type)) errors.screenshot = 'Only PNG, JPG and PDF files can be attached.'
  else if (file && file.size > MAX_BYTES) errors.screenshot = 'The file can be at most 5 MB.'
  if (!form.consent) errors.consent = 'Please tick the box so we can contact you.'
  return errors
}

export default function CustomerSupport() {
  const [form, setForm] = useState(EMPTY)
  const [file, setFile] = useState(null)
  const [errors, setErrors] = useState({})
  const [problem, setProblem] = useState('')
  const [sending, setSending] = useState(false)
  const [ticketNo, setTicketNo] = useState('')
  const formRef = useRef(null)
  const doneRef = useRef(null)

  const put = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }))
    setErrors((e) => ({ ...e, [key]: undefined }))
  }
  const set = (key) => (e) => put(key, e.target.type === 'checkbox' ? e.target.checked : e.target.value)

  useEffect(() => {
    if (!ticketNo) return
    window.scrollTo(0, 0)
    doneRef.current?.focus({ preventScroll: true })
  }, [ticketNo])

  function showErrors(next) {
    setErrors(next)
    const first = ORDER.find((key) => next[key])
    if (first) formRef.current?.querySelector(`[name="${first}"]`)?.focus()
  }

  async function submit(e) {
    e.preventDefault()
    if (sending) return
    setProblem('')
    const found = check(form, file)
    showErrors(found)
    if (Object.keys(found).length) return
    setSending(true)
    try {
      const body = new FormData()
      Object.entries(form).forEach(([key, value]) => body.append(key, String(value)))
      if (file) body.append('screenshot', file)
      const r = await fetch(API, { method: 'POST', body })
      const j = await r.json().catch(() => ({}))
      if (r.ok && j.ticket_no) setTicketNo(j.ticket_no)
      else {
        if (j.fields) showErrors(j.fields)
        setProblem(j.error || 'Could not send. Please try again.')
      }
    } catch {
      setProblem('No connection. Please try again.')
    }
    setSending(false)
  }

  // Wires a field to its error message for screen readers.
  const field = (name) => ({ name, 'aria-invalid': errors[name] ? true : undefined, 'aria-describedby': errors[name] ? `err-${name}` : undefined })
  const err = (name) => errors[name] && <small className="wl-err" id={`err-${name}`}>{errors[name]}</small>
  const req = <span className="cs-req" aria-hidden="true"> *</span>

  return (
    <Layout links={links}>
      <section className="otp-demo">
        <div className="otp-card cs-card">
          {ticketNo ? (
            <div className="cs-done" role="status" tabIndex={-1} ref={doneRef}>
              <h1>Ticket #{ticketNo} created.</h1>
              <p>We&apos;ve emailed a copy to <strong>{form.email.trim()}</strong>. Our reply will come to this email.</p>
              <a className="btn btn-primary btn-lg" href="/">Back to Getnera</a>
            </div>
          ) : (
            <>
              <h1>How can we help?</h1>
              <p className="otp-lead">Tell us the problem. We reply by email, usually within 24 hours.</p>
              <form className="wl-form" onSubmit={submit} ref={formRef} noValidate>
                <div className="wl-grid">
                  <label><span>Full name{req}</span><input {...field('name')} value={form.name} onChange={set('name')} autoComplete="name" maxLength={80} required />{err('name')}</label>
                  <label><span>Email{req}</span><input {...field('email')} type="email" value={form.email} onChange={set('email')} autoComplete="email" maxLength={160} placeholder="you@company.com" required />{err('email')}</label>
                  <label><span>Phone / WhatsApp (optional)</span><input {...field('phone')} type="tel" value={form.phone} onChange={set('phone')} autoComplete="tel" maxLength={20} />{err('phone')}</label>
                  <label><span>Business name (optional)</span><input {...field('business')} value={form.business} onChange={set('business')} autoComplete="organization" maxLength={120} />{err('business')}</label>
                </div>
                <fieldset className="cs-choice">
                  <legend>Already a Getnera customer?{req}</legend>
                  {[['yes', 'Yes'], ['no', 'No']].map(([value, label]) => (
                    <label key={value}><input {...field('is_customer')} type="radio" value={value} checked={form.is_customer === value} onChange={set('is_customer')} required /> {label}</label>
                  ))}
                  {err('is_customer')}
                </fieldset>
                <label><span>What do you need help with?{req}</span>
                  <select {...field('topic')} value={form.topic} onChange={set('topic')} required>
                    <option value="" disabled>Choose one</option>
                    {TOPICS.map((topic) => <option key={topic}>{topic}</option>)}
                  </select>{err('topic')}
                </label>
                <label><span>Describe the problem{req}</span>
                  <textarea {...field('description')} rows={6} maxLength={2000} value={form.description} onChange={set('description')} placeholder="What happened, and what did you expect?" required />
                  {err('description')}
                </label>
                <label><span>Screenshot (optional, PNG, JPG or PDF, max 5 MB)</span>
                  <input {...field('screenshot')} type="file" accept=".png,.jpg,.jpeg,.pdf" onChange={(e) => { setFile(e.target.files[0] || null); setErrors((x) => ({ ...x, screenshot: undefined })) }} />
                  {err('screenshot')}
                </label>
                <input className="wl-hp" name="website" tabIndex={-1} autoComplete="off" value={form.website} onChange={set('website')} aria-hidden="true" />
                <label className="wl-check">
                  <input {...field('consent')} type="checkbox" checked={form.consent} onChange={set('consent')} required />
                  <span>I agree Getnera may contact me about this request.{req}</span>
                </label>
                {err('consent')}
                {problem && <p className="wl-err" role="alert">{problem}</p>}
                <button className="btn btn-primary btn-lg" type="submit" disabled={sending}>
                  {sending ? 'Sending…' : 'Send to support'} <IconArrow width={20} height={20} />
                </button>
              </form>
            </>
          )}
        </div>
      </section>
    </Layout>
  )
}
