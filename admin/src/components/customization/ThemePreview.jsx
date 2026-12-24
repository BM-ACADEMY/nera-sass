import React, { useLayoutEffect, useRef, useState } from 'react';
import { FaWhatsapp } from 'react-icons/fa';
import getneraLogo from '@/assets/getnera-logo.png';
import { NumbersIcon, ReportsIcon, TemplatesIcon, UsersIcon, WorkspacesIcon } from '../NavIcons';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { themeVars } from '../../theme/engine';
import { revealFrom } from '../../theme/reveal';

const MENU = {
  customer: { name: 'Getnera', sub: 'Your workspace', label: 'Sales', items: [[WorkspacesIcon, 'Dashboard'], [UsersIcon, 'Leads'], [FaWhatsapp, 'WhatsApp Chat'], [TemplatesIcon, 'Templates'], [ReportsIcon, 'Reports']] },
  admin: { name: 'Getnera Admin', sub: '12 workspaces', label: 'Customers', items: [[WorkspacesIcon, 'Workspaces'], [NumbersIcon, 'WhatsApp Numbers'], [TemplatesIcon, 'Templates'], [FaWhatsapp, 'WhatsApp Chat'], [UsersIcon, 'Users & Team']] },
};

// `logo`: the address of the panel's own logo, null for the bundled one.
// `rail`: folded to icons. `children`: a seasonal effect.
export const MiniSidebar = React.forwardRef(({ panel, theme, logo = null, rail = false, className, children }, ref) => {
  const menu = MENU[panel];
  return (
    <div ref={ref} style={themeVars(theme)} className={cn('theme-scope sidebar-surface absolute inset-0 flex flex-col bg-sidebar text-sidebar-foreground', className)}>
      {children}
      <div className="flex items-center gap-2 border-b border-sidebar-border/70 px-2.5 py-2.5">
        <img src={logo || getneraLogo} alt="" className={cn('size-7 shrink-0 rounded-md object-contain', !logo && 'bg-sidebar-logo p-0.5')} />
        <div className={cn('min-w-0 leading-tight', rail && 'hidden')}>
          <div className="truncate text-[12px] font-bold text-sidebar-accent-foreground">{menu.name}</div>
          <div className="truncate text-[10px] text-sidebar-muted">{menu.sub}</div>
        </div>
      </div>
      <div className="flex-1 px-2 py-2.5">
        <div className={cn('px-2 pb-1.5 text-[9px] font-semibold tracking-wider text-sidebar-label uppercase', rail && 'invisible')}>{menu.label}</div>
        {menu.items.map(([Icon, label], index) => (
          <div
            key={label}
            className={cn(
              'mb-0.5 flex h-7 items-center gap-2 rounded-md px-2 text-[11px] font-medium [&_svg]:size-3.5 [&_svg]:shrink-0',
              index === 0 && 'bg-sidebar-primary font-semibold text-sidebar-primary-foreground',
              index === 1 && 'bg-sidebar-accent text-sidebar-accent-foreground',
              index > 1 && 'text-sidebar-item'
            )}
          >
            <Icon /> {!rail && <span className="truncate">{label}</span>}
          </div>
        ))}
      </div>
      <div data-effect-floor="" className="flex items-center gap-2 border-t border-sidebar-border/70 px-2.5 py-2.5">
        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-sidebar-accent text-[10px] font-bold text-sidebar-accent-foreground">A</span>
        <div className={cn('min-w-0 leading-tight', rail && 'hidden')}>
          <div className="truncate text-[11px] font-semibold">Account</div>
          <div className="truncate text-[9.5px] text-sidebar-subtle">name@example.com</div>
        </div>
      </div>
    </div>
  );
});
MiniSidebar.displayName = 'MiniSidebar';

/**
 * A small copy of the panel in the edited theme. `reveal` is { id, x, y } for
 * the click that chose the current colour, else null. `live`: a picker or
 * slider is being dragged, so nothing fades and the preview keeps up with it.
 *
 * A clicked colour is a new sidebar laid over the old one and uncovered by a
 * growing circle. Another click before it ends adds one more on top; the
 * covered ones go when the one above them finishes. So nothing waits in a
 * queue and no old colour flashes back.
 */
const ThemePreview = ({ panel, theme, logo, reveal, live }) => {
  const [layers, setLayers] = useState([{ id: 0, panel, theme }]);
  const newest = useRef(null);
  const top = layers.at(-1);

  // Adjusted while rendering, so the preview never paints a stale colour.
  if (top.theme !== theme || top.panel !== panel) {
    const isClick = reveal && reveal.id !== top.id && top.panel === panel;
    setLayers(isClick
      ? [...layers.slice(-3), { id: reveal.id, panel, theme, origin: reveal }]
      : [{ id: reveal?.id ?? top.id, panel, theme }]);
  }

  useLayoutEffect(() => {
    if (!top.origin) return;
    const finish = () => setLayers((all) => {
      const index = all.findIndex((layer) => layer.id === top.id);
      return index > 0 ? all.slice(index) : all;
    });
    const animation = revealFrom(newest.current, top.origin);
    if (animation) animation.onfinish = finish;
    else finish();
  }, [top.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const fade = live ? 'transition-none' : 'transition-colors duration-250 ease-out motion-reduce:transition-none';
  return (
    <div aria-hidden="true" inert className="flex h-[25rem] overflow-hidden rounded-xl border border-border bg-background shadow-sm select-none">
      <div className="relative w-[8.75rem] shrink-0 overflow-hidden sm:w-44" data-testid="preview-sidebar">
        {layers.map((layer, index) => (
          <MiniSidebar
            key={layer.id}
            ref={index === layers.length - 1 ? newest : undefined}
            panel={panel}
            theme={layer.theme}
            logo={logo}
            className={layer.origin && 'theme-revealing'}
          />
        ))}
      </div>
      <div style={themeVars(theme)} className="theme-scope flex min-w-0 flex-1 flex-col" data-testid="preview-page">
        <div className="flex h-11 shrink-0 items-center border-b border-border bg-card px-3 text-[12px] font-semibold">{MENU[panel].items[0][1]}</div>
        <div className="flex flex-col gap-3 p-3">
          <div className="flex gap-3 border-b border-border text-[11px] font-semibold">
            <span className={cn('-mb-px border-b-2 border-primary pb-1.5 text-primary', fade)}>Overview</span>
            <span className="pb-1.5 text-muted-foreground">Activity</span>
          </div>
          <div className="rounded-lg border border-border bg-card p-3">
            <div className="text-[12px] font-semibold">This week</div>
            <div className="mt-2 h-1.5 w-3/4 rounded-full bg-muted" />
            <div className="mt-1.5 h-1.5 w-1/2 rounded-full bg-muted" />
            <div className={cn('mt-3 text-[11px] font-medium text-primary', fade)}>View details</div>
          </div>
          <div className="rounded-lg border border-border bg-card p-3">
            <div className="flex items-center justify-between text-[11px]">
              Notifications
              <span className={cn('flex h-4 w-7 items-center justify-end rounded-full bg-primary p-0.5', fade)}><span className="size-3 rounded-full bg-primary-foreground" /></span>
            </div>
            <div className={cn('mt-3 rounded-md border border-ring px-2 py-1.5 text-[11px] text-muted-foreground ring-[3px] ring-ring/50', fade)}>Search</div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" tabIndex={-1} className={cn('h-7 px-2.5 text-[11px]', fade)}>Save changes</Button>
            <Button size="sm" variant="outline" tabIndex={-1} className="h-7 px-2.5 text-[11px]">Cancel</Button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ThemePreview;
