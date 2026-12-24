import { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { Separator } from '@/components/ui/separator';
import { SECTIONS } from './AppSidebar.jsx';
import PageBreadcrumbs from './PageBreadcrumbs.jsx';
import NotificationBell from './NotificationBell.jsx';
import PageSearch from './PageSearch.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { mySections, hasSection } from '../../views/settings/teamPolicy.js';
import { findSection } from '../../views/settings/settingsPolicy.js';
import { useApiOnly } from '../../views/developer/ApiOnlyContext.js';
import { API_ONLY_PATHS } from '../../views/developer/workspaceTypePolicy.js';

// Optional product label next to the breadcrumbs (build setting); nothing is
// shown when it is not set.
const PRODUCT_LABEL = (import.meta.env.VITE_PRODUCT_LABEL || '').trim();

// Pages opened from the profile menu, which the sidebar does not list.
const PROFILE_PAGES = { settings: 'Settings', billing: 'Billing', account: 'My sessions' };

// The trail for an address: sidebar section > page > what is open inside it.
const breadcrumbsFor = (pathname) => {
  const isPage = (item) => pathname === item.path || pathname.startsWith(`${item.path}/`);
  const group = SECTIONS.find(({ items }) => items.some(isPage));
  const page = group?.items.find(isPage);
  const [first, second] = pathname.split('/').filter(Boolean);
  if (!page) {
    const label = PROFILE_PAGES[first] || 'Dashboard';
    const settingsSection = first === 'settings' && second ? findSection(second) : null;
    return settingsSection ? [{ label, to: '/settings' }, { label: settingsSection.title }] : [{ label }];
  }
  const crumbs = [{ label: group.label }, { label: page.label, to: page.path }];
  if (first === 'templates' && second) crumbs.push({ label: second === 'new' ? 'New template' : 'Edit template' });
  if (first === 'support' && second) crumbs.push({ label: 'Ticket' });
  // A section named like its page: no "Plugins > Plugins".
  return group.label === page.label ? crumbs.slice(1) : crumbs;
};

// Only the pages in the sidebar; other addresses are not routed. Pages this
// person was not given (section, owner, notStaff) are left out.
const SEARCH_PAGES = [
  { path: '/dashboard', section: 'dashboard', label: 'Dashboard', desc: 'Overview and quick stats' },
  { path: '/leads', section: 'leads', label: 'Leads', desc: 'View, filter, and manage all leads' },
  { path: '/sales-tasks', section: 'sales_tasks', label: 'Sales Task', desc: 'Manage your daily sales activities' },
  { path: '/calendar', section: 'plugins', label: 'Calendar', desc: 'Google Calendar, booking hours and meetings' },
  { path: '/plugins', section: 'plugins', label: 'Plugins', desc: 'Google Calendar, Google Meet and more' },
  { path: '/inbox', section: 'inbox', label: 'WhatsApp Chat', desc: 'Chat directly with your leads' },
  { path: '/whatsapp', owner: true, label: 'WhatsApp Number', desc: 'Your connected number, status and business profile' },
  { path: '/templates', section: 'templates', label: 'Templates', desc: 'Your WhatsApp message templates' },
  { path: '/campaigns', section: 'campaigns', label: 'Campaigns', desc: 'Send bulk WhatsApp messages' },
  { path: '/brain', section: 'ai_brain', label: 'AI Brain', desc: 'Configure AI assistant behavior' },
  { path: '/reports', section: 'reports', label: 'Reports', desc: 'Detailed analytics and performance' },
  { path: '/settings', label: 'Settings', desc: 'Profile, workspace, brand profile and security' },
  { path: '/billing', notStaff: true, fullApp: true, label: 'Billing', desc: 'Plan, usage, wallet and invoices' },
  { path: '/team', label: 'Team', desc: 'Who can sign in to this workspace' },
  { path: '/support', label: 'Support', desc: 'Raise a ticket and follow the answers' },
  { path: '/developer/api-keys', owner: true, apiOnly: true, label: 'API Keys', desc: 'Create and revoke Messaging API keys' },
  { path: '/developer/delivery-log', owner: true, apiOnly: true, label: 'Delivery Log', desc: 'Every OTP and notification sent through the API' },
  { path: '/developer/usage', owner: true, apiOnly: true, label: 'Usage & Plan', desc: 'API plan, this month\'s usage and alerts' },
  { path: '/developer/docs', apiOnly: true, label: 'API Docs', desc: 'Endpoints, code examples and errors' },
];

// API only workspaces: only their own pages (Settings stays); full app
// workspaces: the API pages are left out of search.
const inWorkspace = (p, apiOnly) => (apiOnly
  ? !p.fullApp && (p.path === '/settings' || API_ONLY_PATHS.some((base) => p.path === base || p.path.startsWith(`${base}/`)))
  : !p.apiOnly);

export const Header = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const apiOnly = useApiOnly();

  const [searchOpen, setSearchOpen] = useState(false);
  const sections = mySections(user);
  const pages = SEARCH_PAGES.filter((p) => inWorkspace(p, apiOnly) && hasSection(sections, p.section) && (!p.owner || user?.role === 'owner') && (!p.notStaff || user?.role !== 'staff'));

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <header className="sticky top-0 z-10 flex h-16 shrink-0 items-center gap-2 border-b border-border bg-card px-4 md:px-6">
      <SidebarTrigger className="-ml-1" />
      <Separator orientation="vertical" className="mr-2 data-[orientation=vertical]:h-4" />
      <PageBreadcrumbs items={breadcrumbsFor(location.pathname)} />
      {PRODUCT_LABEL && <span className="hidden text-xs text-muted-foreground sm:inline">{PRODUCT_LABEL}</span>}
      <div className="ml-auto flex shrink-0 items-center gap-2 pl-2">
        <button type="button" onClick={() => setSearchOpen(true)} aria-label="Search pages" aria-haspopup="dialog"
          className="group flex size-10 cursor-pointer items-center justify-center gap-2.5 rounded-lg border border-border bg-background text-sm text-muted-foreground outline-none transition-[width,background-color,border-color,color] duration-300 ease-out hover:border-slate-300 hover:bg-card hover:text-slate-700 focus-visible:ring-2 focus-visible:ring-[color:var(--brand-600,var(--color-teal-600))] motion-reduce:transition-none lg:w-60 lg:justify-start lg:px-3 lg:hover:w-72 lg:focus-visible:w-72">
          <Search size={17} className="shrink-0" />
          <span className="hidden whitespace-nowrap lg:inline">Search pages</span>
          <kbd className="ml-auto hidden shrink-0 rounded border border-border bg-muted px-1.5 py-0.5 font-sans text-[11px] lg:inline">Ctrl K</kbd>
        </button>
        <NotificationBell />
      </div>
      <PageSearch open={searchOpen} onOpenChange={setSearchOpen} pages={pages} onPick={(path) => { setSearchOpen(false); navigate(path); }} />
    </header>
  );
};
