import { renderToString } from 'react-dom/server'
import Home from './pages/Home'
import Privacy from './pages/Privacy'
import Terms from './pages/Terms'
import DataDeletion from './pages/DataDeletion'
import OtpDemo from './pages/OtpDemo'

const pages = { home: Home, privacy: Privacy, terms: Terms, dataDeletion: DataDeletion, otpDemo: OtpDemo }

export function render(page) {
  const Page = pages[page]
  return renderToString(<Page />)
}
