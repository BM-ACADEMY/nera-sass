import { renderToString } from 'react-dom/server'
import Home from './pages/Home'
import Privacy from './pages/Privacy'
import Terms from './pages/Terms'
import DataDeletion from './pages/DataDeletion'
import OtpDemo from './pages/OtpDemo'
import Developers from './pages/Developers'
import CustomerSupport from './pages/CustomerSupport'
import { PLANS_API, setBuiltInPlans } from './lib/plans'

export { PLANS_API, setBuiltInPlans }

const pages = { home: Home, privacy: Privacy, terms: Terms, dataDeletion: DataDeletion, otpDemo: OtpDemo, developers: Developers, customerSupport: CustomerSupport }

export function render(page) {
  const Page = pages[page]
  return renderToString(<Page />)
}
