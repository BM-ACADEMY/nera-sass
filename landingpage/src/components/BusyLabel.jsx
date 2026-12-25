import { IconArrow } from './Icons'

// The label of a form button. While the form is being sent the arrow becomes the
// loader's dot; both texts keep their room, so the button does not change size.
export default function BusyLabel({ busy, idle, sending }) {
  return (
    <>
      <span className="btn-label"><span data-off={busy || undefined}>{idle}</span><span data-off={!busy || undefined}>{sending}</span></span>
      {busy ? <i className="btn-dot" aria-hidden="true" /> : <IconArrow width={20} height={20} />}
    </>
  )
}
