import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useScroll, useMotionValueEvent } from 'framer-motion'
import { Logo } from './Icons'
import AccountMenu from './AccountMenu'

// The app on app.getnera.in leaves these two cookies while someone is signed in
// (client/src/services/signedInCookie.js). Display only: they prove nothing.
function readSignedIn() {
  const cookies = Object.fromEntries(document.cookie.split('; ').map((c) => [c.slice(0, c.indexOf('=')), c.slice(c.indexOf('=') + 1)]))
  if (cookies.gn_signed_in !== '1') return null
  try { return { name: decodeURIComponent(cookies.gn_name || '').trim() } } catch { return { name: '' } }
}

export default function Nav({ links, menu = false }) {
  const { scrollY } = useScroll()
  const [hidden, setHidden] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const [signedIn, setSignedIn] = useState(null)
  const [open, setOpen] = useState(null) // null, 'menu' or 'account': never both
  const header = useRef(null)
  const toggle = useRef(null)
  const account = useRef(null)
  const accountButton = useRef(null)
  const openedAt = useRef(0)

  // Read after hydration (the page is prerendered), and again when the visitor comes back.
  useEffect(() => {
    const check = () => {
      const next = readSignedIn()
      setSignedIn(next)
      if (!next) setOpen((o) => (o === 'account' ? null : o))
    }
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

  // Close the open menu on Escape or a press outside it.
  useEffect(() => {
    if (!open) return
    const area = open === 'account' ? account : header
    const button = open === 'account' ? accountButton : toggle
    const onPointer = (e) => { if (!area.current?.contains(e.target)) setOpen(null) }
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      setOpen(null)
      button.current?.focus({ preventScroll: true })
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
    // The page glides on a little after scrolling; that tail must not close a card just opened.
    const settling = open === 'account' && Math.abs(y - openedAt.current) <= 8
    setHidden(!settling && y > prev && y > 240)
    if (open === 'account' ? !settling : Math.abs(y - prev) > 4) setOpen(null)
    setScrolled(y > 24)
  })

  // The bar may be hidden while its button still has the focus.
  const toggleAccount = (show) => {
    setOpen(show ? 'account' : null)
    if (!show) return
    openedAt.current = scrollY.get()
    setHidden(false)
  }

  return (
    <motion.header
      ref={header}
      className={`nav ${scrolled || open === 'menu' ? 'is-scrolled' : ''} ${menu ? 'has-menu' : ''}`}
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
            <AccountMenu key={l.href} name={signedIn.name} open={open === 'account'} onToggle={toggleAccount}
              rootRef={account} buttonRef={accountButton} />
          ) : (
            <a key={l.href} href={l.href} className={l.cta ? 'nav-cta' : l.minor ? 'nav-minor' : 'nav-login'}>
              {l.label}
            </a>
          ))}
          {menu && (
            <button type="button" className="nav-toggle" ref={toggle} onClick={() => setOpen(open === 'menu' ? null : 'menu')}
              aria-expanded={open === 'menu'} aria-controls="nav-menu" aria-label={open === 'menu' ? 'Close menu' : 'Open menu'}>
              <i /><i />
            </button>
          )}
        </nav>
        <AnimatePresence>
          {menu && open === 'menu' && (
            <motion.nav id="nav-menu" className="nav-menu" aria-label="Menu"
              initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.18 }}>
              {links.filter((l) => !l.cta && !(signedIn && l.label === 'Login')).map((l) => (
                <a key={l.href} href={l.href} onClick={() => setOpen(null)}>{l.label}</a>
              ))}
            </motion.nav>
          )}
        </AnimatePresence>
      </div>
    </motion.header>
  )
}
