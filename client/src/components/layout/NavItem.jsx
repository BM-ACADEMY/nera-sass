import { useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import { FaWhatsapp } from 'react-icons/fa';
import NavBadge from '../../theme/NavBadge.jsx';
import { SidebarMenuButton, SidebarMenuItem, useSidebar } from '@/components/ui/sidebar';
import { lockHint } from '../../utils/planAccess.js';
import './navlock.css';

/**
 * One page in the sidebar. `lock`: its row in plan_access.locked, or null. A
 * locked page stays visible, grey with a lock and without number or dot; it
 * opens the page that says which plan has it. When it unlocks, the lock fades
 * out and the row lights up once.
 */
export default function NavItem({ item, active, badge, dot, lock, onOpen }) {
  const { isMobile } = useSidebar();
  const locked = Boolean(lock);
  const [state, setState] = useState({ locked, opened: false });
  if (locked !== state.locked) setState({ locked, opened: !locked });
  useEffect(() => {
    if (!state.opened) return undefined;
    const timer = setTimeout(() => setState((now) => ({ ...now, opened: false })), 1600);
    return () => clearTimeout(timer);
  }, [state.opened]);

  const Icon = item.icon;
  const count = locked ? 0 : badge;
  const showDot = !locked && dot;
  const tooltip = locked
    ? { children: `${item.label}: ${lockHint(lock)}`, hidden: isMobile }
    : count || showDot ? `${item.label} (${count ? `${count} ` : ''}${item.badgeText})` : item.label;
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={active}
        tooltip={tooltip}
        onClick={onOpen}
        data-locked={locked || undefined}
        data-opened={state.opened || undefined}
        className="getnera-nav-item group-data-[collapsible=icon]:size-9! group-data-[collapsible=icon]:p-0!"
      >
        <span className="getnera-nav-icon">{item.whatsapp ? <FaWhatsapp className="ni-whatsapp" /> : <Icon />}</span>
        <span className="getnera-nav-label">{item.label}</span>
        {(locked || state.opened) && <span className="nav-lock" aria-hidden="true"><Lock /></span>}
        {locked && <span className="sr-only">, locked. {lockHint(lock)}</span>}
        <NavBadge count={count} dot={showDot} text={item.badgeText} />
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}
