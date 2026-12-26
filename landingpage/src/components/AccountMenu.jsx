import { useEffect, useRef } from 'react'
import { IconChat, IconChevron, IconDashboard, IconSettings, IconUser } from './Icons'

const APP = 'https://app.getnera.in'
const ITEMS = [
  { href: `${APP}/dashboard`, label: 'Go to dashboard', Icon: IconDashboard, main: true },
  { href: `${APP}/settings`, label: 'Settings', Icon: IconSettings },
  { href: `${APP}/support`, label: 'Support', Icon: IconChat },
]

// First letter as the reader sees it: a Tamil letter keeps its vowel sign.
function firstLetter(name) {
  const letter = typeof Intl !== 'undefined' && Intl.Segmenter
    ? [...new Intl.Segmenter().segment(name)][0].segment
    : [...name][0]
  return letter.toLocaleUpperCase()
}

// Header button for someone signed in on the app, and the card it opens.
// Nav owns the open state and closes it on Escape, an outside press and scrolling.
// There is no "Log out": the cookies behind this are display only.
export default function AccountMenu({ name, open, onToggle, rootRef, buttonRef }) {
  const card = useRef(null)
  const byKeyboard = useRef(false)

  const focusItem = (index) => {
    const items = card.current?.querySelectorAll('a')
    // preventScroll: a scroll would close the card again.
    if (items?.length) items[(index + items.length) % items.length].focus({ preventScroll: true })
  }

  useEffect(() => {
    if (open && byKeyboard.current) focusItem(0)
    byKeyboard.current = false
  }, [open])

  const onKeyDown = (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (!step && !(open && (e.key === 'Home' || e.key === 'End'))) return
    if (!open) {
      if (step !== 1) return
      e.preventDefault()
      byKeyboard.current = true
      onToggle(true)
      return
    }
    e.preventDefault()
    const at = [...card.current.querySelectorAll('a')].indexOf(document.activeElement)
    if (step) focusItem(at < 0 && step < 0 ? -1 : at + step)
    else focusItem(e.key === 'Home' ? 0 : -1)
  }

  return (
    <div className="nav-account" ref={rootRef} onKeyDown={onKeyDown}
      onBlur={(e) => { if (open && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) onToggle(false) }}>
      <button type="button" className="nav-account-btn" ref={buttonRef}
        aria-expanded={open} aria-controls="nav-account-card" aria-label={name ? `${name}, account menu` : 'Account menu'}
        onClick={(e) => {
          byKeyboard.current = !open && e.detail === 0 // Enter and Space
          onToggle(!open)
        }}>
        <span className="nav-account-pic">{name ? firstLetter(name) : <IconUser width={20} height={20} />}</span>
        <span className="nav-account-name">{name || 'Account'}</span>
        <IconChevron className="nav-account-arrow" width={16} height={16} strokeWidth={2.4} />
      </button>
      {open && (
        <div id="nav-account-card" className="nav-account-card" ref={card}>
          <p className="nav-account-who">Signed in as <strong>{name || 'Your Getnera account'}</strong></p>
          {ITEMS.map(({ href, label, Icon, main }) => (
            <a key={href} href={href} className={main ? 'is-main' : undefined} onClick={() => onToggle(false)}>
              <Icon width={19} height={19} />{label}
            </a>
          ))}
        </div>
      )}
    </div>
  )
}
