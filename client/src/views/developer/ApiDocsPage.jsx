import { useState } from 'react';
import { FiCheck, FiCopy, FiDownload, FiBookOpen } from 'react-icons/fi';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { API_BASE_URL, ENDPOINTS, ERRORS, LIMITS, errorByCode, snippets, postmanCollection } from '../../utils/apiDocs.js';

/**
 * /developer/docs: Messaging API reference (OTP, notifications) for customers'
 * own developers. Static content from utils/apiDocs.js; no API calls.
 */

const NAV = [
  ['getting-started', 'Getting started'],
  ['authentication', 'Authentication'],
  ['send-otp', 'Send OTP'],
  ['verify-otp', 'Verify OTP'],
  ['send-notification', 'Send notification'],
  ['usage', 'Usage'],
  ['errors', 'Errors'],
  ['limits', 'Limits'],
];

const LANGS = [['curl', 'cURL'], ['node', 'Node'], ['php', 'PHP'], ['python', 'Python']];

const endpoint = (id) => ENDPOINTS.find((e) => e.id === id);

function CopyButton({ text, label = 'Copy' }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* clipboard blocked: nothing to do */ }
  };
  return (
    <button type="button" onClick={copy} aria-label={label}
      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-300 hover:bg-slate-700 hover:text-white">
      {copied ? <FiCheck size={12} /> : <FiCopy size={12} />} {copied ? 'Copied' : label}
    </button>
  );
}

function CodeBlock({ code, title }) {
  return (
    <div className="overflow-hidden rounded-lg border border-slate-800 bg-slate-900">
      <div className="flex items-center justify-between border-b border-slate-800 px-3 py-1.5">
        <span className="text-xs font-medium text-slate-400">{title}</span>
        <CopyButton text={code} />
      </div>
      <pre className="overflow-x-auto p-3 text-[12.5px] leading-relaxed text-slate-100"><code>{code}</code></pre>
    </div>
  );
}

function CodeTabs({ item }) {
  const [lang, setLang] = useState('curl');
  const code = snippets(item)[lang];
  return (
    <div className="overflow-hidden rounded-lg border border-slate-800 bg-slate-900">
      <div className="flex items-center justify-between border-b border-slate-800 px-2">
        <div className="flex" role="tablist">
          {LANGS.map(([id, name]) => (
            <button key={id} type="button" role="tab" aria-selected={lang === id} onClick={() => setLang(id)}
              className={`px-3 py-2 text-xs font-medium ${lang === id ? 'border-b-2 border-blue-400 text-white' : 'text-slate-400 hover:text-slate-200'}`}>
              {name}
            </button>
          ))}
        </div>
        <CopyButton text={code} />
      </div>
      <pre className="overflow-x-auto p-3 text-[12.5px] leading-relaxed text-slate-100"><code>{code}</code></pre>
    </div>
  );
}

function MethodUrl({ item }) {
  const url = `${API_BASE_URL}${item.path}`;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 font-mono text-sm">
      <Badge variant={item.method === 'GET' ? 'success' : 'info'}>{item.method}</Badge>
      <span className="break-all text-foreground">{url}</span>
    </div>
  );
}

function Table({ head, rows }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full text-left text-sm">
        <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
          <tr>{head.map((h) => <th key={h} className="px-3 py-2 font-semibold">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row[0]} className="border-t border-border align-top">
              {row.map((cell, i) => <td key={i} className={`px-3 py-2 ${i === 0 ? 'font-mono text-[13px] text-foreground' : 'text-muted-foreground'}`}>{cell}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Section({ id, title, children }) {
  return (
    <section id={id} className="scroll-mt-20 border-b border-border pb-8 last:border-b-0">
      <h3 className="mb-3 text-base font-bold text-foreground">{title}</h3>
      <div className="flex flex-col gap-4 text-sm leading-relaxed text-muted-foreground">{children}</div>
    </section>
  );
}

const Mono = ({ children }) => <code className="rounded bg-muted px-1 py-0.5 font-mono text-[12.5px] text-foreground">{children}</code>;

function EndpointSection({ id }) {
  const item = endpoint(id);
  return (
    <Section id={id} title={item.title}>
      <p>{item.summary}</p>
      <MethodUrl item={item} />
      {item.fields.length > 0 && <Table head={['Field', 'Type', 'Required', 'Description']} rows={item.fields} />}
      <CodeTabs item={item} />
      <CodeBlock title="Response 200" code={JSON.stringify(item.response, null, 2)} />
      {item.testResponse && <CodeBlock title="Response 200 with a test key" code={JSON.stringify(item.testResponse, null, 2)} />}
      {item.errors.length > 0 && (
        <Table head={['Error code', 'HTTP', 'When']} rows={item.errors.map((code) => { const e = errorByCode(code); return [e.code, String(e.status), e.when]; })} />
      )}
    </Section>
  );
}

function downloadPostman() {
  const blob = new Blob([JSON.stringify(postmanCollection(), null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'getnera-messaging-api.postman_collection.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function ApiDocsPage() {
  const [active, setActive] = useState('getting-started');
  const go = (id) => {
    setActive(id);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const account = endpoint('account');

  return (
    <div className="mx-auto max-w-6xl p-4 md:p-6">
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-foreground"><FiBookOpen className="text-blue-600" /> Messaging API docs</h2>
          <p className="mt-1 text-sm text-muted-foreground">Send WhatsApp one-time codes and notifications from your own app or website.</p>
        </div>
        <Button variant="outline" size="sm" onClick={downloadPostman}><FiDownload /> Download Postman collection</Button>
      </div>

      <div className="flex flex-col gap-6 md:flex-row">
        <nav className="md:sticky md:top-4 md:h-fit md:w-48 md:shrink-0" aria-label="API docs sections">
          <ul className="flex gap-1 overflow-x-auto md:flex-col">
            {NAV.map(([id, label]) => (
              <li key={id}>
                <button type="button" onClick={() => go(id)}
                  className={`w-full whitespace-nowrap rounded-md px-3 py-1.5 text-left text-sm ${active === id ? 'bg-brand-50 font-semibold text-brand-700' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}>
                  {label}
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <Card className="min-w-0 flex-1 py-5">
          <CardContent className="flex flex-col gap-8">
            <Section id="getting-started" title="Getting started">
              <p>The Messaging API sends WhatsApp messages from your approved business number: one-time codes for sign-in and verification, and utility notifications such as order updates. Every request is JSON over HTTPS.</p>
              <ol className="list-decimal space-y-1 pl-5">
                <li>Ask Getnera support to switch the Messaging API on for your workspace and approve your sending number.</li>
                <li>Get an approved <strong>AUTHENTICATION</strong> template for codes, and <strong>UTILITY</strong> templates for notifications.</li>
                <li>Create an API key in <strong>Developer → API Keys</strong>. Start with a <strong>test key</strong>: it runs every check but sends nothing.</li>
                <li>Call <Mono>GET /account</Mono> to check the key, then send your first code.</li>
              </ol>
              <div className="flex flex-wrap items-center gap-2">
                <span>Base URL</span>
                <span className="rounded-md border border-border bg-muted/40 px-2 py-1 font-mono text-[13px] text-foreground">{API_BASE_URL}</span>
              </div>
              <p>Errors always come back as <Mono>{'{ "error": "...", "code": "..." }'}</Mono> with an HTTP status; some add a field (see Errors).</p>
            </Section>

            <Section id="authentication" title="Authentication">
              <p>Send your key in the <Mono>Authorization</Mono> header as a bearer token, or in <Mono>X-API-Key</Mono>. Keep keys on your server, never in a browser or app. A key is shown once when you create it; revoke it in Developer → API Keys and it stops working on the next request.</p>
              <CodeBlock title="Headers" code={'Authorization: Bearer gnr_live_...\n# or\nX-API-Key: gnr_live_...'} />
              <h4 className="font-semibold text-foreground">Live and test keys</h4>
              <Table head={['Prefix', 'Kind', 'What happens']} rows={[
                ['gnr_live_', 'Live', 'Real WhatsApp messages. Counted in usage and against the per-number limits.'],
                ['gnr_test_', 'Test', 'Same checks (key, switch, sending number, template, country, STOP, rate limit), but nothing is sent to WhatsApp and nothing is counted. Send OTP returns "test": true and the "code", so you can call Verify OTP. Notifications return "status": "accepted" and "test": true. Test codes only verify with a test key, live codes only with a live key.'],
              ]} />
              <p>Each key has its own limit of requests a minute (default {LIMITS.defaultRatePerMinute}, up to {LIMITS.maxRatePerMinute}). Every answer carries <Mono>X-RateLimit-Limit</Mono>, <Mono>X-RateLimit-Remaining</Mono> and <Mono>X-RateLimit-Reset</Mono>; over the limit you get 429 <Mono>RATE_LIMITED</Mono> with <Mono>Retry-After</Mono>.</p>
              <h4 className="font-semibold text-foreground">Check your key</h4>
              <p>{account.summary}</p>
              <MethodUrl item={account} />
              <CodeTabs item={account} />
              <CodeBlock title="Response 200" code={JSON.stringify(account.response, null, 2)} />
            </Section>

            <EndpointSection id="send-otp" />
            <EndpointSection id="verify-otp" />
            <EndpointSection id="send-notification" />
            <EndpointSection id="usage" />

            <Section id="errors" title="Errors">
              <p>Use <Mono>code</Mono> in your logic; <Mono>error</Mono> is a short message for logs. Every send that does not go out is listed with its reason in your delivery log.</p>
              <Table head={['Code', 'HTTP', 'When', 'Extra field']} rows={ERRORS.map((e) => [e.code, String(e.status), e.when, e.extra || ''])} />
              <CodeBlock title="Example" code={JSON.stringify({ error: 'That code is not correct.', code: 'OTP_INCORRECT', attempts_left: 2 }, null, 2)} />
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
              <p>Days are India days (midnight IST). Test keys are not held to the per-number limits, but are held to the per-key rate limit.</p>
            </Section>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
