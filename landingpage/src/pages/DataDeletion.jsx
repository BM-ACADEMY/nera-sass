import LegalPage from '../components/LegalPage'

const links = [
  { href: '/', label: 'Home', minor: true },
  { href: '/privacy-policy', label: 'Privacy', minor: true },
  { href: 'https://app.getnera.in/login', label: 'Login' },
  { href: '/#contact', label: 'Request a demo', cta: true },
]

const mail = <a href="mailto:support@getnera.in?subject=Getnera%20data%20deletion%20request">support@getnera.in</a>

const sections = [
  {
    id: 'businesses',
    title: '1. If you are a business using Getnera',
    body: (
      <>
        <p>You can delete conversations and contacts inside Getnera at any time.</p>
        <p>To delete your whole account and all its data, email {mail} from your account's registered email with the subject "Getnera data deletion request". Include your business name.</p>
        <p>If you connected Getnera through Facebook or WhatsApp, you can also remove Getnera's access at any time in your Facebook settings under Settings and privacy, then Business integrations. Removing access stops new data from reaching Getnera. To delete the data we already hold, send the email above.</p>
      </>
    ),
  },
  {
    id: 'customers',
    title: "2. If you messaged a business that uses Getnera",
    body: (
      <>
        <p>The business you messaged controls your messages and contact details. Please ask that business first.</p>
        <p>You can also email {mail} with your WhatsApp number and the business's name. We will pass on your request and help the business act on it.</p>
      </>
    ),
  },
  {
    id: 'what-happens',
    title: '3. What happens next',
    body: (
      <ul>
        <li>We confirm your request within 7 days and complete it within 30 days.</li>
        <li>We delete account data, WhatsApp messages, media, contacts, leads and access tokens.</li>
        <li>We keep invoices and payment records only as long as Indian tax and company law requires.</li>
        <li>Copies in backups are removed when those backups expire, within 90 days.</li>
      </ul>
    ),
  },
  {
    id: 'contact',
    title: '4. Contact',
    body: <p>Afra Ventures Private Limited<br />78, Lenin Street, Kosapalayam, Saram, Puducherry 605013, India<br />Email: {mail}<br />Phone: <a href="tel:+918015359971">+91 80153 59971</a></p>,
  },
]

export default function DataDeletion() {
  return (
    <LegalPage
      title="Data Deletion"
      updated="5 December 2026"
      intro="How to delete your data from Getnera."
      sections={sections}
      links={links}
    />
  )
}
