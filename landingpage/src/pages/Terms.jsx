import LegalPage from '../components/LegalPage'
import { sections, meta } from '../legal/terms'

const links = [
  { href: '/', label: 'Home', minor: true },
  { href: '/privacy-policy', label: 'Privacy', minor: true },
  { href: 'https://app.getnera.in/login', label: 'Login' },
  { href: '/#contact', label: 'Join the waitlist', cta: true },
]

export default function Terms() {
  return <LegalPage {...meta} sections={sections} links={links} />
}
