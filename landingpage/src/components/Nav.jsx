import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useScroll, useMotionValueEvent } from 'framer-motion'
import { Logo } from './Icons'

const DASHBOARD = 'https://app.getnera.in'

// The app on app.getnera.in leaves these two cookies while someone is signed in
// (client/src/services/signedInCookie.js). Display only: they prove nothing.
function readSignedIn() {
  const cookies = Object.fromEntries(document.cookie.split('; ').map((c) => [c.slice(0, c.indexOf('=')), c.slice(c.indexOf('=') + 1)]))
  if (cookies.gn_signed_in !== '1') return null
  try { return { name: decodeURIComponent(cookies.gn_name || '') } } catch { return { name: '' } }
}

export default function Nav({ links, menu = false }) {
  const { scrollY } = useScroll()
  const [hidden, setHidden] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const [signedIn, setSignedIn] = useState(null)
  const [open, setOpen] = useState(false)
  const header = useRef(null)
  const toggle = useRef(null)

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

  // Small screens: close the menu on Escape or a press outside it.
  useEffect(() => {
    if (!open) return
    const onPointer = (e) => { if (!header.current?.contains(e.target)) setOpen(false) }
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      toggle.current?.focus()
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  useMotionValueEvent(scrollY, 'change', (y) => {
    const prev = scrollY.getPrevious() ?? 0
    setHidden(y > prev && y > 240)
    if (Math.abs(y - prev) > 4) setOpen(false)
    setScrolled(y > 24)
  })

  return (
    <motion.header
      ref={header}
      className={`nav ${scrolled || open ? 'is-scrolled' : ''} ${menu ? 'has-menu' : ''}`}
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
            <a key={l.href} href={l.href} className={l.cta ? 'nav-cta' : l.minor ? 'nav-minor' : 'nav-login'}>
              {l.label}
            </a>
          ))}
          {menu && (
            <button type="button" className="nav-toggle" ref={toggle} onClick={() => setOpen(!open)}
              aria-expanded={open} aria-controls="nav-menu" aria-label={open ? 'Close menu' : 'Open menu'}>
              <i /><i />
            </button>
          )}
        </nav>
        <AnimatePresence>
          {menu && open && (
            <motion.nav id="nav-menu" className="nav-menu" aria-label="Menu"
              initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.18 }}>
              {links.filter((l) => !l.cta && !(signedIn && l.label === 'Login')).map((l) => (
                <a key={l.href} href={l.href} onClick={() => setOpen(false)}>{l.label}</a>
              ))}
            </motion.nav>
          )}
        </AnimatePresence>
      </div>
    </motion.header>
  )
}
