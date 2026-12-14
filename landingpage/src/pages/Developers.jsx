import { useState } from 'react'
import Layout from '../components/Layout'
// One source for the in-app docs (app.getnera.in/developer/docs) and this public page.
import { API_BASE_URL, ENDPOINTS, ERRORS, LIMITS, errorByCode, snippets } from '../../../client/src/utils/apiDocs.js'

// #520: public Messaging API docs. An outside developer must be able to send a
// first OTP from this page alone, so everything they need is here: base URL,
// keys, working samples in cURL, Node, PHP and Python, error codes and limits.

const links = [
  { href: '/', label: 'Home', minor: true },
  { href: '/otp-demo', label: 'Try the OTP demo', minor: true },
  { href: 'https://app.getnera.in/login', label: 'Login' },
  { href: 'mailto:support@getnera.in?subject=Messaging%20API', label: 'Get API access', cta: true },
]

const NAV = [
  ['quick-start', 'Quick start'],
  ['authentication', 'Authentication'],
  ['send-otp', 'Send OTP'],
  ['verify-otp', 'Verify OTP'],
  ['send-notification', 'Send notification'],
  ['usage', 'Usage'],
  ['errors', 'Errors'],
  ['limits', 'Limits'],
]

const LANGS = [['curl', 'cURL'], ['node', 'Node'], ['php', 'PHP'], ['python', 'Python']]

const endpoint = (id) => ENDPOINTS.find((e) => e.id === id)
const json = (v) => JSON.stringify(v, null, 2)

function CopyButton({ text }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch { /* clipboard blocked */ }
  }
  return <button type="button" className="dv-copy" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>
}

function CodeBlock({ title, code }) {
  return (
    <div className="dv-code">
      <div className="dv-code-head"><span>{title}</span><CopyButton text={code} /></div>
      <pre><code>{code}</code></pre>
    </div>
  )
}

function CodeTabs({ item }) {
  const [lang, setLang] = useState('curl')
  const code = snippets(item)[lang]
  return (
    <div className="dv-code">
      <div className="dv-code-head">
        <div role="tablist" className="dv-tabs">
          {LANGS.map(([id, name]) => (
            <button key={id} type="button" role="tab" aria-selected={lang === id} className={lang === id ? 'on' : ''} onClick={() => setLang(id)}>{name}</button>
          ))}
        </div>
        <CopyButton text={code} />
      </div>
      <pre><code>{code}</code></pre>
    </div>
  )
}

function MethodUrl({ item }) {
  return (
    <p className="dv-url"><span className={`dv-method ${item.method === 'GET' ? 'get' : 'post'}`}>{item.method}</span><code>{API_BASE_URL}{item.path}</code></p>
  )
}

function Table({ head, rows }) {
  return (
    <div className="dv-table">
      <table>
        <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row[0]}>{row.map((cell, i) => <td key={i} className={i === 0 ? 'mono' : ''}>{cell}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Section({ id, title, children }) {
  return (
    <section id={id} className="dv-section">
      <h2>{title}</h2>
      {children}
    </section>
  )
}

function EndpointSection({ id }) {
  const item = endpoint(id)
  return (
    <Section id={id} title={item.title}>
      <p>{item.summary}</p>
      <MethodUrl item={item} />
      {item.fields.length > 0 && <Table head={['Field', 'Type', 'Required', 'Description']} rows={item.fields} />}
      <CodeTabs item={item} />
      <CodeBlock title="Response 200" code={json(item.response)} />
      {item.testResponse && <CodeBlock title="Response 200 with a test key" code={json(item.testResponse)} />}
      {item.errors.length > 0 && (
        <Table head={['Error code', 'HTTP', 'When']} rows={item.errors.map((c) => { const e = errorByCode(c); return [e.code, String(e.status), e.when] })} />
      )}
    </Section>
  )
}

export default function Developers() {
  const account = endpoint('account')
  return (
    <Layout links={links}>
      <main className="dv">
        <header className="dv-hero">
          <p className="eyebrow">Messaging API</p>
          <h1>WhatsApp <em>OTP</em> and notifications for your app</h1>
          <p className="dv-lead">Send one-time codes and order updates from your own business number on WhatsApp. JSON over HTTPS, one key, four calls.</p>
          <p className="dv-base"><span>Base URL</span><code>{API_BASE_URL}</code></p>
        </header>

        <div className="dv-body">
          <nav className="dv-nav" aria-label="Sections">
            {NAV.map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}
          </nav>

          <div className="dv-content">
            <Section id="quick-start" title="Quick start">
              <ol>
                <li><strong>Get access.</strong> Write to <a href="mailto:support@getnera.in?subject=Messaging%20API">support@getnera.in</a>. We create your Getnera workspace, connect your WhatsApp business number and switch the Messaging API on.</li>
                <li><strong>Templates.</strong> You need an approved <strong>AUTHENTICATION</strong> template for codes, and <strong>UTILITY</strong> templates for notifications. We help you get them approved by Meta.</li>
                <li><strong>Create a key.</strong> Sign in at <a href="https://app.getnera.in/login">app.getnera.in</a> and open <strong>Developer → API Keys</strong>. Start with a <strong>test key</strong>: it runs every check but sends nothing.</li>
                <li><strong>Check the key</strong> with <code>GET /account</code>, then send your first code with <code>POST /otp/send</code> and check it with <code>POST /otp/verify</code>.</li>
              </ol>
              <p>Phone numbers are in international format without <code>+</code>, for example <code>919876543210</code>. Errors always come back as <code>{'{ "error": "...", "code": "..." }'}</code> with an HTTP status.</p>
            </Section>

            <Section id="authentication" title="Authentication">
              <p>Send your key in the <code>Authorization</code> header as a bearer token, or in <code>X-API-Key</code>. Keep keys on your server, never in a browser or mobile app. A key is shown once when you create it; revoke it in Developer → API Keys and it stops working on the next request.</p>
              <CodeBlock title="Headers" code={'Authorization: Bearer gnr_live_...\n# or\nX-API-Key: gnr_live_...'} />
              <Table head={['Prefix', 'Kind', 'What happens']} rows={[
                ['gnr_live_', 'Live', 'Real WhatsApp messages. Counted in usage and against the per-number limits.'],
                ['gnr_test_', 'Test', 'Same checks, but nothing is sent to WhatsApp and nothing is counted. Send OTP returns "test": true and the "code", so you can call Verify OTP. Test codes only verify with a test key, live codes only with a live key.'],
              ]} />
              <p>Each key has its own limit of requests a minute (default {LIMITS.defaultRatePerMinute}, up to {LIMITS.maxRatePerMinute}). Every answer carries <code>X-RateLimit-Limit</code>, <code>X-RateLimit-Remaining</code> and <code>X-RateLimit-Reset</code>; over the limit you get 429 <code>RATE_LIMITED</code> with <code>Retry-After</code>.</p>
              <h3>Check your key</h3>
              <p>{account.summary}</p>
              <MethodUrl item={account} />
              <CodeTabs item={account} />
              <CodeBlock title="Response 200" code={json(account.response)} />
            </Section>

            <EndpointSection id="send-otp" />
            <EndpointSection id="verify-otp" />
            <EndpointSection id="send-notification" />
            <EndpointSection id="usage" />

            <Section id="errors" title="Errors">
              <p>Use <code>code</code> in your logic; <code>error</code> is a short message for logs.</p>
              <Table head={['Code', 'HTTP', 'When', 'Extra field']} rows={ERRORS.map((e) => [e.code, String(e.status), e.when, e.extra || ''])} />
              <CodeBlock title="Example" code={json({ error: 'That code is not correct.', code: 'OTP_INCORRECT', attempts_left: 2 })} />
            </Section>

            <Section id="limits" title="Limits">
              <Table head={['Limit', 'Value']} rows={[
                ['Code length', `${LIMITS.otpDigits} digits`],
                ['Code valid for', `${LIMITS.otpTtlSeconds / 60} minutes`],
                ['Wrong tries per code', String(LIMITS.otpMaxAttempts)],
                ['Gap between codes to one number', `${LIMITS.otpResendSeconds} seconds`],
                ['Codes per number per day', String(LIMITS.otpPerNumberPerDay)],
                ['Notifications per number per day', String(LIMITS.notificationsPerNumberPerDay)],
                ['Countries', 'India (+91) only'],
                ['Notification parameters', `Up to ${LIMITS.maxParameters}, each up to ${LIMITS.maxParameterLength} characters`],
                ['Requests per key', `${LIMITS.defaultRatePerMinute} a minute by default (1 to ${LIMITS.maxRatePerMinute})`],
                ['Active keys per workspace', String(LIMITS.maxActiveKeys)],
              ]} />
              <p>Days are India days (midnight IST). Test keys are not held to the per-number limits, but are held to the per-key rate limit. Only transactional messages: no marketing through the Messaging API.</p>
            </Section>
          </div>
        </div>
      </main>
    </Layout>
  )
}
