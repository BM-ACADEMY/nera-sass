import { useEffect, useState } from 'react'
import { motion, useScroll, useMotionValueEvent } from 'framer-motion'
import { Logo } from './Icons'

const DASHBOARD = 'https://app.getnera.in'

// The app on app.getnera.in leaves these two cookies while someone is signed in
// (client/src/services/signedInCookie.js). Display only: they prove nothing.
function readSignedIn() {
  const cookies = Object.fromEntries(document.cookie.split('; ').map((c) => [c.slice(0, c.indexOf('=')), c.slice(c.indexOf('=') + 1)]))
  if (cookies.gn_signed_in !== '1') return null
  try { return { name: decodeURIComponent(cookies.gn_name || '') } } catch { return { name: '' } }
}

export default function Nav({ links }) {
  const { scrollY } = useScroll()
  const [hidden, setHidden] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const [signedIn, setSignedIn] = useState(null)

  // Read after hydration (the page is prerendered), and again when the visitor comes back.
  useEffect(() => {
    const check = () => setSignedIn(readSignedIn())
    check()
    window.addEventListener('focus', check)
    window.addEventListener('pageshow', check)
    document.addEventListener('visibilitychange', check)
    return () => {
      window.removeEventListener('focus', check)
      window.removeEventListener('pageshow', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])

  useMotionValueEvent(scrollY, 'change', (y) => {
    const prev = scrollY.getPrevious() ?? 0
    setHidden(y > prev && y > 240)
    setScrolled(y > 24)
  })

  return (
    <motion.header
      className={`nav ${scrolled ? 'is-scrolled' : ''}`}
      initial={{ y: -80, opacity: 0 }}
      animate={{ y: hidden ? -100 : 0, opacity: 1 }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="wrap nav-inner">
        <a className="brand" href="/" aria-label="Getnera home">
          <Logo size={34} mark />
          <span>Getnera</span>
        </a>
        <nav className={`nav-links ${signedIn ? 'is-signed-in' : ''}`}>
          {links.map((l) => signedIn && l.label === 'Login' ? (
            <span key={l.href} className="nav-me">
              {signedIn.name && <span className="nav-hi">Hi {signedIn.name}</span>}
              <a href={DASHBOARD} className="nav-dash">Go to dashboard</a>
            </span>
          ) : (
            <a key={l.href} href={l.href} className={l.cta ? 'nav-cta' : l.minor ? 'nav-minor' : undefined}>
              {l.label}
            </a>
          ))}
        </nav>
      </div>
    </motion.header>
  )
}
