import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { IconArrow, IconBook, IconChat, IconInbox, IconMail } from './Icons'

// Contacts come from docs/support-contacts.md. Keep them in step.
const OPTIONS = [
  {
    href: `https://wa.me/919403892971?text=${encodeURIComponent('Hi, I need help with Getnera.')}`,
    Icon: IconChat, title: 'Chat on WhatsApp', note: '+91 94038 92971', external: true,
  },
  { href: 'mailto:support@getnera.in', Icon: IconMail, title: 'Email us', note: 'support@getnera.in' },
  { href: '/customer-support', Icon: IconInbox, title: 'Report a problem', note: 'Send details and a screenshot' },
  { href: '#faq', Icon: IconBook, title: 'Common questions', note: 'Setup, pricing and AI replies' },
]

export default function HelpWidget() {
  const [open, setOpen] = useState(false)
  const root = useRef(null)
  const button = useRef(null)

  useEffect(() => {
    if (!open) return
    const onPointer = (e) => { if (!root.current?.contains(e.target)) setOpen(false) }
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      button.current?.focus()
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <aside className="help" ref={root} aria-label="Help">
      {/* The button comes first so Tab moves from it into the open panel. */}
      <button
        type="button"
        className="help-btn"
        ref={button}
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls="help-panel"
      >
        {open ? <span className="help-x" aria-hidden="true">×</span> : <IconChat width={20} height={20} />}
        {open ? 'Close' : 'Help'}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            id="help-panel"
            className="help-panel"
            data-lenis-prevent
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          >
            <p className="help-title">How can we help?</p>
            <ul>
              {OPTIONS.map(({ href, Icon, title, note, external }) => (
                <li key={href}>
                  <a href={href} onClick={() => setOpen(false)} {...(external && { target: '_blank', rel: 'noopener noreferrer' })}>
                    <span className="help-ico"><Icon width={20} height={20} /></span>
                    <span className="help-text"><strong>{title}</strong><small>{note}</small></span>
                    <IconArrow width={16} height={16} />
                  </a>
                </li>
              ))}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </aside>
  )
}
