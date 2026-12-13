import { motion } from 'framer-motion'
import { IconBell, IconBook, IconLink, IconTag, IconLayers, IconTeam } from '../components/Icons'

const MINI = [
  () => (<div className="mm mm-camp"><div className="mm-bar"><i /></div><span><b>1,240</b> sent</span><span><b>86%</b> read</span><span><b>212</b> replied</span></div>),
  () => (<div className="mm mm-cal"><span className="mm-date"><small>SAT</small><b>14</b></span><span><b>11:00 AM · Site visit</b><small>Google Meet link sent ✓</small></span></div>),
  () => (<div className="mm mm-brain"><span>Services</span><span>Prices</span><span>Policies</span><em>✦ 42 answers learned</em></div>),
  () => (<div className="mm mm-src"><span className="fb">Facebook</span><span className="ig">Instagram</span><span className="csv">CSV</span><i>→</i><b>Leads</b></div>),
  () => (<div className="mm mm-team">{['Ar', 'Ka', 'Sa'].map((x) => <i key={x}>{x}</i>)}<span>3 follow-ups due today</span></div>),
  () => (<div className="mm mm-rep">{[40, 64, 52, 80, 70, 96].map((h, k) => <i key={k} style={{ height: `${h}%`, animationDelay: `${k * 0.08}s` }} />)}<span>₹2.4L this month</span></div>),
]

const ITEMS = [
  { icon: IconBell, title: 'Bulk campaigns', text: 'Send an approved template to a filtered list, like every hot lead, and watch sent, delivered, read and replied counts live.' },
  { icon: IconLink, title: 'Bookings with Google Calendar', text: 'The AI can book a slot from a WhatsApp chat, add it to your Google Calendar and share a Google Meet link when you need one.' },
  { icon: IconBook, title: 'AI Brain', text: 'Teach the AI your services, prices and policies once. It answers from that, and passes the chat to your team when it is unsure.' },
  { icon: IconTag, title: 'Leads from everywhere', text: 'Import leads from a CSV file or bring in Facebook and Instagram lead ads, then follow up on WhatsApp from the same place.' },
  { icon: IconTeam, title: 'Team and follow-up tasks', text: 'Give every lead an owner, add labels and follow-up tasks, and see who is waiting on a reply.' },
  { icon: IconLayers, title: 'Reports', text: 'See how many leads came in, how many became customers and the revenue they brought, day by day.' },
]

export default function MoreFeatures() {
  return (
    <section className="more">
      <div className="wrap">
        <div className="section-head more-head">
          <p className="eyebrow"><span className="dot" /> And there is more</p>
          <h2>One place for every WhatsApp customer, <em>from first message to repeat order</em>.</h2>
        </div>
        <div className="more-grid">
          {ITEMS.map(({ icon: Icon, title, text }, i) => { const Mini = MINI[i]; return (
            <motion.article key={title} className={`more-card mc-${i}`}
              initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.3 }}
              transition={{ delay: (i % 3) * 0.1, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}>
              <span className="more-ico"><Icon width={20} height={20} /></span>
              <h3>{title}</h3>
              <p>{text}</p>
              <Mini />
            </motion.article>
          ) })}
        </div>
      </div>
    </section>
  )
}
