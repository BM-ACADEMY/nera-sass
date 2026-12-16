import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useAnimate } from 'framer-motion'
import { Logo, IconChat, IconTag, IconCheck, IconSpark, IconBell, IconLayers, IconInbox } from '../components/Icons'

// A look at the customer panel: sidebar, WhatsApp chat list and one live chat
// that plays on a loop. Names and numbers are examples.
const NAV = [
  ['Overview', [['Dashboard', IconLayers]]],
  ['Sales', [['Leads', IconTag], ['Sales Task', IconCheck]]],
  ['WhatsApp', [['WhatsApp Chat', IconChat, true], ['Templates', IconInbox], ['Campaigns', IconBell]]],
  ['AI', [['AI Brain', IconSpark]]],
]

// Each loop plays a different customer, so the demo never repeats back to back.
const m = (from, text, delay = 1000) => ({ kind: 'msg', from, text, delay })
const typing = { kind: 'typing', delay: 700 }
const SCENES = [
  {
    name: 'Ravi Kumar', phone: '+91 98xxx xxx21', time: '10:42', tags: ['New lead', 'Site visit · Sat 4 PM'],
    script: [m('in', 'Hi, what is the price for a 2 BHK flat?', 900), typing,
      m('out', 'Hi Ravi 👋 2 BHK starts at ₹58 lakh. Would you like to visit the site this weekend?'), { kind: 'tag1', delay: 800 },
      m('in', 'Yes, Saturday 4 PM'), typing,
      m('out', 'Done ✅ Site visit on Saturday, 4 PM. We will remind you a day before.'), { kind: 'tag2', delay: 900 }],
  },
  {
    name: 'Priya S', phone: '+91 90xxx xxx48', time: '10:31', tags: ['Booked', 'Reminder · Sun 10 AM'],
    script: [m('in', 'Sunday clinic open ah? Teeth cleaning price evvalavu?', 900), typing,
      m('out', 'Vanakkam Priya 😊 Sunday 10 AM – 2 PM open. Teeth cleaning ₹800. 11 AM slot book pannatuma?'),
      m('in', 'Ok, 11 AM book pannunga'), typing,
      m('out', 'Booked ✅ Sunday 11 AM. Oru naal munnadi reminder anuppuvom.'), { kind: 'tag1', delay: 800 }, { kind: 'tag2', delay: 900 }],
  },
  {
    name: 'Mohan Traders', phone: '+91 94xxx xxx07', time: '09:40', tags: ['Order', 'Payment link sent'],
    script: [m('in', 'Please share the catalogue for steel racks', 900), typing,
      m('out', 'Sure! Here is our catalogue 📄 The 5-shelf rack is ₹4,200. How many do you need?'), { kind: 'tag1', delay: 800 },
      m('in', '10 pieces, delivery to Madurai'), typing,
      m('out', '10 × ₹4,200 = ₹42,000 with free delivery to Madurai 🚚 Sending the payment link now.'), { kind: 'tag2', delay: 900 }],
  },
  {
    name: 'Anitha', phone: '+91 87xxx xxx63', time: '09:58', tags: ['Trial booked', 'Handed to team'],
    script: [m('in', 'Do you have morning batches for ladies?', 900), typing,
      m('out', 'Yes 💪 Ladies batch runs 6 – 8 AM, Monday to Saturday. Would you like a free trial class?'),
      m('in', 'Yes tomorrow. Can I talk to the trainer also?'), typing,
      m('out', 'Trial booked for tomorrow 6 AM ✅ Our trainer Kavya will call you shortly.'), { kind: 'tag1', delay: 800 }, { kind: 'tag2', delay: 900 }],
  },
]

let nextScene = 0
function useScenes() {
  const [scene, setScene] = useState(() => nextScene++ % SCENES.length)
  const [step, setStep] = useState(0)
  const script = SCENES[scene].script
  useEffect(() => {
    const end = step >= script.length
    const t = setTimeout(() => {
      if (!end) return setStep(step + 1)
      setStep(0)
      setScene((scene + 1) % SCENES.length)
    }, end ? 2000 : script[step].delay)
    return () => clearTimeout(t)
  }, [step, scene, script])
  const seen = script.slice(0, step)
  return {
    scene,
    msgs: seen.map((s, i) => ({ ...s, id: `${scene}-${i}` })).filter((s) => s.kind === 'msg'),
    typing: seen.at(-1)?.kind === 'typing',
    tag1: seen.some((s) => s.kind === 'tag1'),
    tag2: seen.some((s) => s.kind === 'tag2'),
  }
}

function ChatScreen() {
  const { scene, msgs, typing, tag1, tag2 } = useScenes()
  const live = SCENES[scene]
  const list = [live, ...SCENES.filter((c) => c !== live)]
  return (
    <div className="ap-screen ap-chatscreen">
        <div className="ap-list">
          <div className="ap-search">Search chats</div>
          {list.map((c) => (
            <motion.div layout key={c.name} className={`ap-row ${c === live ? 'on' : ''}`} data-click={c === live ? 1 : undefined}>
              <span className="ap-av">{c.name[0]}</span>
              <div>
                <strong>{c.name}<em>{c.time}</em></strong>
                <small>{c === live && msgs.length ? msgs.at(-1).text : c.script[c.script.length - 2].text}</small>
              </div>
            </motion.div>
          ))}
        </div>

        <div className="ap-chat">
          <div className="ap-chat-head">
            <span className="ap-av">{live.name[0]}</span>
            <div><strong>{live.name}</strong><small>{live.phone}</small></div>
            <AnimatePresence>
              {tag1 && <motion.span key={`a${scene}`} className="pill pill-green" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ opacity: 0 }}>{live.tags[0]}</motion.span>}
              {tag2 && <motion.span key={`b${scene}`} className="pill ap-pill-blue" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ opacity: 0 }}>{live.tags[1]}</motion.span>}
            </AnimatePresence>
          </div>
          <div className="ap-msgs">
            <AnimatePresence initial={false} mode="popLayout">
              {msgs.map((m) => (
                <motion.div key={m.id} className={`bubble ${m.from}`} layout
                  initial={{ opacity: 0, y: 16, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 26 }} exit={{ opacity: 0 }}>
                  {m.from === 'out' && <span className="bubble-ai"><IconSpark width={10} height={10} /> AI reply</span>}
                  <p>{m.text}</p>
                </motion.div>
              ))}
              {typing && (
                <motion.div key="typing" className="bubble out typing" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  <span /><span /><span />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          <div className="ap-input"><span>Type a message</span><i data-click="2"><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M3.4 20.4 21 12 3.4 3.6 3.4 10l12.6 2-12.6 2z" /></svg></i></div>
        </div>
    </div>
  )
}

// ---- count up a number from 0 ----
function useCount(to, ms = 1400, delay = 0) {
  const [v, setV] = useState(0)
  useEffect(() => {
    let raf, start
    const t = setTimeout(() => {
      const tick = (now) => {
        start ??= now
        const k = Math.min(1, (now - start) / ms)
        setV(Math.round(to * (1 - Math.pow(1 - k, 3))))
        if (k < 1) raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
    }, delay)
    return () => { clearTimeout(t); cancelAnimationFrame(raf) }
  }, [to, ms, delay])
  return v
}
const Num = ({ to, delay, suffix = '' }) => <>{useCount(to, 1400, delay).toLocaleString('en-IN')}{suffix}</>
const pop = (d) => ({ initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0, transition: { delay: d * 0.55, duration: 0.55, ease: [0.22, 1, 0.36, 1] } } })

function useTyped(text, start, speed = 45) {
  const [n, setN] = useState(0)
  useEffect(() => {
    if (!start || n >= text.length) return
    const t = setTimeout(() => setN(n + 1), speed)
    return () => clearTimeout(t)
  }, [n, start, text, speed])
  return text.slice(0, n)
}

const LEADS = [
  ['Ravi Kumar', '2 BHK flat', '+91 98xxx xxx21', 'Instagram', 'Hot', 86],
  ['Sneha M', 'Teeth cleaning', '+91 90xxx xxx48', 'WhatsApp', 'Warm', 62],
  ['Mohan Traders', 'Steel racks', '+91 94xxx xxx07', 'Facebook', 'Hot', 91],
  ['Lakshmi V', 'Gym membership', '+91 87xxx xxx63', 'Website', 'New', 35],
  ['Imran K', 'Catalogue', '+91 99xxx xxx12', 'Facebook', 'Cold', 20],
  ['Divya R', 'Site visit', '+91 93xxx xxx55', 'Instagram', 'Converted', 100],
]
const STATUS_CLS = { Hot: 'ap-hot', Warm: 'ap-warm', Cold: 'ap-cold', New: 'ap-cold', Converted: 'pill-green' }

function LeadsScreen() {
  const [tab, setTab] = useState('All')
  const [open, setOpen] = useState(null)
  const first = tab === 'All'
  const rows = tab === 'All' ? LEADS : LEADS.filter((r) => r[4] === tab)
  return (
    <div className="ap-screen ap-pad">
      <motion.div className="ap-pagehead" {...pop(0)}>
        <div><strong>Lead Management</strong><small><Num to={128} delay={100} /> total leads</small></div>
        <span className="ap-btn">Import CSV</span><span className="ap-btn">Export</span><span className="ap-btn ap-btn-main">+ Add Lead</span>
      </motion.div>
      <motion.div className="ap-tabs" {...pop(0.2)}>
        {['All', 'New', 'Hot', 'Warm', 'Cold', 'Converted'].map((t) => (
          <span key={t} className={tab === t ? 'on' : ''} data-click={t === 'Hot' ? 1 : undefined} onClick={() => setTab(t)}>{t}</span>
        ))}
      </motion.div>
      <div className="ap-table">
        <div className="ap-tr ap-tr-leads ap-th"><span>Lead</span><span>Phone</span><span>Source</span><span>Status</span><span>Score</span></div>
        <AnimatePresence mode="popLayout" initial={false}>
          {rows.map(([n, interest, ph, src, st, score], i) => (
            <motion.div layout key={n} className="ap-tr ap-tr-leads"
              initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0, transition: { delay: first ? 0.25 + i * 0.12 : i * 0.05, duration: first ? 0.5 : 0.25 } }} exit={{ opacity: 0, transition: { duration: 0.2 } }}
              data-click={tab === 'Hot' && i === 0 ? 2 : undefined} onClick={() => setOpen(LEADS.find((r) => r[0] === n))}>
              <span><i className="ap-av">{n[0]}</i><span><b>{n}</b><small>{interest}</small></span></span>
              <span>{ph}</span><span><em className="ap-src">{src}</em></span>
              <span><em className={`pill ${STATUS_CLS[st]}`}>{st}</em></span>
              <span className="ap-score"><i><motion.span initial={{ width: 0 }} animate={{ width: `${score}%` }} transition={{ delay: 0.5 + i * 0.12, duration: 0.8 }} /></i>{score}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      <AnimatePresence>
        {open && (
          <motion.div className="ap-drawer" initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }} transition={{ type: 'spring', stiffness: 260, damping: 30 }}>
            <div className="ap-drawer-head"><span className="ap-av">{open[0][0]}</span><div><strong>{open[0]}</strong><small>{open[2]}</small></div><em className={`pill ${STATUS_CLS[open[4]]}`}>{open[4]}</em></div>
            <div className="ap-kv"><small>Interested in</small><b>{open[1]}</b></div>
            <div className="ap-kv"><small>Source</small><b>{open[3]} ad</b></div>
            <div className="ap-kv"><small>Lead score</small><b>{open[5]} / 100</b></div>
            <small className="ap-tl-h">Activity</small>
            {[['Asked for price on WhatsApp', '10:41'], ['AI replied with price list', '10:41'], ['Site visit booked · Sat 4 PM', '10:43']].map(([t, h], i) => (
              <motion.div key={t} className="ap-tl" initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0, transition: { delay: 0.25 + i * 0.15 } }}><i />{t}<small>{h}</small></motion.div>
            ))}
            <span className="ap-launch">Open WhatsApp chat</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function TemplateScreen() {
  const [cat, setCat] = useState(null)
  const [saved, setSaved] = useState(0)
  const name = useTyped('appointment_reminder', !!cat, 25)
  const body = useTyped('Hi {{1}}, this is a reminder for your appointment tomorrow at {{2}}. Reply YES to confirm.', name.length >= 20, 12)
  useEffect(() => { if (saved !== 1) return; const t = setTimeout(() => setSaved(2), 900); return () => clearTimeout(t) }, [saved])
  return (
    <div className="ap-screen ap-pad">
      <motion.div className="ap-pagehead" {...pop(0)}>
        <div><strong>Create WhatsApp Template</strong><small>Build your template with live preview</small></div>
      </motion.div>
      <div className="ap-tpl">
        <motion.div className="ap-form" {...pop(0.15)}>
          <label>Category *</label>
          <div className="ap-cats">
            {[['📢', 'Marketing', 'Promotions & offers'], ['🔔', 'Utility', 'Order & transactional'], ['🔐', 'Authentication', 'OTP & verification']].map(([e, c, d]) => (
              <span key={c} className={cat === c ? 'on' : ''} data-click={c === 'Utility' ? 1 : undefined} onClick={() => setCat(c)}>
                <b>{e} {c}</b><small>{d}</small>
              </span>
            ))}
          </div>
          <label>Template Name *</label>
          <div className="ap-field ap-mono">{name || <i>e.g. promo_offer_v1</i>}</div>
          <label>Message Body *</label>
          <div className="ap-field ap-body-f">{body}<small>{body.length}/1024</small></div>
          <div className="ap-form-foot">
            {saved === 0 && <span className="ap-btn">Cancel</span>}
            {saved === 0
              ? <span className="ap-btn ap-btn-main" data-click={body.length > 80 ? 2 : undefined} onClick={() => setSaved(1)}>✓ Save &amp; submit</span>
              : <motion.em key={saved} className={`pill ${saved === 2 ? 'pill-green' : 'ap-warm'}`} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>
                  {saved === 2 ? '✓ approved by Meta' : '⏳ pending'}
                </motion.em>}
          </div>
        </motion.div>
        <motion.div className="ap-preview" {...pop(0.3)}>
          <div className="ap-tp">
            <div className="ap-tp-head"><strong>Template preview</strong><span className="ap-tp-play">▶</span></div>
            <div className="ap-tp-chat">
              {body && (
                <motion.div className="ap-tp-msg" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
                  <p>{body.replace('{{1}}', 'Ravi').replace('{{2}}', '4:00 PM')}</p>
                  <div className="ap-tp-foot"><span>Sunrise Homes</span><span>10:42 AM</span></div>
                </motion.div>
              )}
            </div>
          </div>
          {cat && <span className="pill ap-pill-blue">{cat}</span>}
        </motion.div>
      </div>
    </div>
  )
}

function CampaignScreen() {
  const [aud, setAud] = useState(null)
  const [live, setLive] = useState(false)
  const name = useTyped('Appointment reminder · Sunday', true, 25)
  return (
    <div className="ap-screen ap-pad">
      <motion.div className="ap-pagehead" {...pop(0)}>
        <div><strong>Bulk Campaigns</strong><small>Send bulk WhatsApp messages using approved templates</small></div>
        <span className="ap-btn ap-btn-main">+ New Campaign</span>
      </motion.div>
      <AnimatePresence mode="wait">
        {!live ? (
          <motion.div key="form" className="ap-camp" exit={{ opacity: 0, y: -10 }}>
            <motion.div className="ap-card" {...pop(0.15)}>
              <h5>Campaign Setup</h5>
              <label>Campaign name</label><div className="ap-field">{name}</div>
              <label>Target audience status</label>
              <div className="ap-tabs ap-tabs-sm">
                {['New leads', 'Hot leads', 'All leads'].map((x) => (
                  <span key={x} className={aud === x ? 'on' : ''} data-click={x === 'Hot leads' ? 1 : undefined} onClick={() => setAud(x)}>{x}</span>
                ))}
              </div>
              {aud && <motion.small className="ap-note" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>214 contacts selected</motion.small>}
            </motion.div>
            <motion.div className="ap-card" {...pop(0.3)}>
              <h5>Message &amp; Schedule</h5>
              <label>Select approved template</label><div className="ap-field ap-mono">appointment_reminder <em className="pill pill-green">✓ approved</em></div>
              <label>Delivery method</label>
              <div className="ap-tabs ap-tabs-sm"><span className="on">Send Now</span><span>Schedule Later</span></div>
              <span className="ap-launch" data-click={aud ? 2 : undefined} onClick={() => setLive(true)}>Launch Immediately</span>
            </motion.div>
          </motion.div>
        ) : (
          <motion.div key="live" className="ap-live" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
            <div className="ap-banner"><span className="ap-pulse" /><div><small>● Live</small><strong>Appointment reminder · Sunday</strong></div><span className="ap-chip">Hot leads · 214</span></div>
            <div className="ap-stats4">
              {[['Sent', 214], ['Delivered', 209], ['Read', 171], ['Replied', 58]].map(([l, n], i) => (
                <motion.div key={l} className="ap-stat" {...pop(0.1 + i * 0.15)}>
                  <small>{l}</small><b><Num to={n} delay={150 + i * 150} /></b>
                  <i><motion.span initial={{ width: 0 }} animate={{ width: `${(n / 214) * 100}%` }} transition={{ delay: 0.2 + i * 0.1, duration: 1 }} /></i>
                </motion.div>
              ))}
            </div>
            <div className="ap-people">
              {['Ravi Kumar', 'Mohan Traders', 'Priya S'].map((x, n) => (
                <motion.div key={x} className="ap-person" {...pop(0.8 + n * 0.25)}>
                  <span className="ap-av">{x[0]}</span><span>{x}</span><em>✓✓ Read</em>
                </motion.div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

const SCREENS = { reply: ChatScreen, leads: LeadsScreen, template: TemplateScreen, campaign: CampaignScreen }
const ACTIVE_NAV = { reply: 'WhatsApp Chat', leads: 'Leads', template: 'Templates', campaign: 'Campaigns' }
const CURSOR = { reply: { label: 'AI Reply' }, leads: { label: 'Leads' }, template: { label: 'Templates' }, campaign: { label: 'Campaigns' } }
const URL = { reply: 'inbox', leads: 'leads', template: 'templates', campaign: 'campaigns' }

// Glides to each point, pauses, presses (shrink + ripple), then moves on.
function Cursor({ label, clicks: count, screen }) {
  const [scope, animate] = useAnimate()
  const [clicks, setClicks] = useState([])
  useEffect(() => {
    let alive = true
    const wait = (ms) => new Promise((r) => setTimeout(r, ms))
    const find = async (n) => {
      for (let t = 0; t < 80 && alive; t++) {
        const el = scope.current?.parentElement?.querySelector(`[data-screen="${screen}"] [data-click="${n}"]`)
        if (el && getComputedStyle(el).opacity > 0.9) return el
        await wait(100)
      }
      return null
    }
    const run = async () => {
      await animate(scope.current, { left: '50%', top: '108%' }, { duration: 0 })
      await wait(250)
      for (let n = 1; n <= count && alive; n++) {
        const el = await find(n)
        if (!el || !alive) return
        const stage = scope.current.parentElement.getBoundingClientRect()
        const r = el.getBoundingClientRect()
        const x = r.left - stage.left + r.width / 2
        const y = r.top - stage.top + r.height / 2
        await animate(scope.current, { left: x, top: y }, { duration: 0.85, ease: [0.65, 0, 0.35, 1] })
        if (!alive) return
        await animate('.ap-cursor-arrow', { scale: 0.78 }, { duration: 0.12 })
        setClicks((c) => [...c, Date.now()])
        el.classList.add('ap-pressed')
        el.click()
        setTimeout(() => el.classList.remove('ap-pressed'), 260)
        await animate('.ap-cursor-arrow', { scale: 1 }, { type: 'spring', stiffness: 500, damping: 15 })
        await wait(450)
      }
    }
    run()
    return () => { alive = false }
  }, [])
  return (
    <div ref={scope} className="ap-cursor" aria-hidden="true">
      {clicks.map((id) => (
        <motion.i key={id} className="ap-ripple" initial={{ scale: 0, opacity: 0.6 }} animate={{ scale: 2.6, opacity: 0 }} transition={{ duration: 0.6 }} />
      ))}
      <svg className="ap-cursor-arrow" viewBox="0 0 24 24" width="20" height="20"><path d="M4 3l7 18 2.5-7.5L21 11z" fill="#0d1b14" stroke="#fff" strokeWidth="1.5" strokeLinejoin="round" /></svg>
      <span><i />{label}</span>
    </div>
  )
}

export default function AppPreview({ agent = 'reply' }) {
  const Screen = SCREENS[agent]
  const cur = CURSOR[agent]
  return (
    <div className="ap">
      <div className="hc-app-bar ap-mac"><i /><i /><i /><span>app.getnera.in/{URL[agent]}</span></div>
      <div className="ap-mstatus" aria-hidden="true"><b>9:41</b><i className="ap-notch" /><span>▂▄▆ ◔</span></div>
      <div className="ap-mhead" aria-hidden="true"><Logo size={24} /><strong>{ACTIVE_NAV[agent]}</strong><small>Sunrise Homes</small></div>
      <div className="ap-body">
        <aside className="ap-side">
          <div className="ap-brand"><Logo size={28} /><div><strong>Getnera</strong><small>Sunrise Homes</small></div></div>
          {NAV.map(([group, items]) => (
            <div key={group} className="ap-group">
              <small>{group}</small>
              {items.map(([label, Icon]) => (
                <span key={label} className={ACTIVE_NAV[agent] === label ? 'on' : ''}>
                  {ACTIVE_NAV[agent] === label && <motion.i layoutId="ap-nav" className="ap-nav-bg" transition={{ type: 'spring', stiffness: 400, damping: 34 }} />}
                  <Icon width={16} height={16} /><b className="ap-nav-label">{label}</b>
                </span>
              ))}
            </div>
          ))}
        </aside>
        <div className="ap-stage">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div key={agent} className="ap-stage-in" data-screen={agent}
              initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}>
              <Screen />
            </motion.div>
          </AnimatePresence>
          {agent !== 'reply' && <Cursor key={`c-${agent}`} label={cur.label} clicks={2} screen={agent} />}
        </div>
      </div>
      <nav className="ap-mtabs" aria-hidden="true">
        {[['WhatsApp Chat', 'Chats', IconChat], ['Leads', 'Leads', IconTag], ['Templates', 'Templates', IconInbox], ['Campaigns', 'Campaigns', IconBell]].map(([k, l, Icon]) => (
          <span key={k} className={ACTIVE_NAV[agent] === k ? 'on' : ''}>
            {ACTIVE_NAV[agent] === k && <motion.i layoutId="ap-mtab" className="ap-mtab-bg" transition={{ type: 'spring', stiffness: 400, damping: 34 }} />}
            <Icon width={18} height={18} /><b>{l}</b>
          </span>
        ))}
      </nav>
    </div>
  )
}
