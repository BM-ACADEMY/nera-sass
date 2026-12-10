import LegalPage from '../components/LegalPage'
import { sections, meta } from '../legal/privacy'

const links = [
  { href: '/', label: 'Home', minor: true },
  { href: '/terms', label: 'Terms', minor: true },
  { href: 'https://app.getnera.in/login', label: 'Login' },
  { href: '/#contact', label: 'Request a demo', cta: true },
]

export default function Privacy() {
  return <LegalPage {...meta} sections={sections} links={links} />
}
