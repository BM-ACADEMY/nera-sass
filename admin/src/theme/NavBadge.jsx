import React, { useState } from 'react';
import './navbadge.css';

/**
 * What waits on a sidebar page: a number (`count`) or a small dot (`dot`).
 * In the icon rail both become a dot on the icon's corner. The number pops once
 * when it goes up. `text` ("unread chats") completes the number for screen
 * readers, which always get the exact one. Place it last inside the menu button.
 */
export default function NavBadge({ count = 0, dot = false, text = '' }) {
  const [pop, setPop] = useState({ count, times: 0 });
  if (count !== pop.count) setPop({ count, times: pop.times + (count > pop.count ? 1 : 0) });
  if (!count && !dot) return null;
  return (
    <>
      <span className="sr-only">{count ? `, ${count} ${text}` : `, ${text}`}</span>
      <span key={pop.times} aria-hidden="true" className={`nb ${count ? 'nb-count' : 'nb-dot'}${pop.times ? ' nb-pop' : ''}`}>{count > 99 ? '99+' : count || null}</span>
    </>
  );
}
