import { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Search, X, FileText } from 'lucide-react';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { Separator } from '@/components/ui/separator';
import { C } from '../../constants/theme.js';
import { SECTIONS } from './AppSidebar.jsx';
import PageBreadcrumbs from './PageBreadcrumbs.jsx';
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
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef(null);
  const [dataMode, setDataMode] = useState(localStorage.getItem('leados_data_mode') || 'live');

  const handleDataModeChange = (mode) => {
    setDataMode(mode);
    localStorage.setItem('leados_data_mode', mode);
    window.location.reload();
  };


  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
      if (e.key === 'Escape' && searchOpen) {
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [searchOpen]);

  useEffect(() => {
    if (searchOpen && searchInputRef.current) {
      searchInputRef.current.focus();
      setSearchQuery('');
    }
  }, [searchOpen]);

  const sections = mySections(user);
  const filteredPages = SEARCH_PAGES.filter((p) => inWorkspace(p, apiOnly) && hasSection(sections, p.section) && (!p.owner || user?.role === 'owner') && (!p.notStaff || user?.role !== 'staff')).filter(p => 
    p.label.toLowerCase().includes(searchQuery.toLowerCase()) || 
    p.desc.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <>
      <header className="sticky top-0 z-10 flex h-16 shrink-0 items-center gap-2 border-b border-border bg-card px-4 md:px-6">
        <SidebarTrigger className="-ml-1" />
        <Separator orientation="vertical" className="mr-2 data-[orientation=vertical]:h-4" />
        <PageBreadcrumbs items={breadcrumbsFor(location.pathname)} />
        {PRODUCT_LABEL && <span className="hidden text-xs text-muted-foreground sm:inline">{PRODUCT_LABEL}</span>}
        <button type="button" onClick={() => setSearchOpen(true)} className="ml-auto hidden h-9 w-56 cursor-pointer items-center gap-2 rounded-md border border-input bg-background px-3 text-sm text-muted-foreground hover:bg-muted md:flex">
          <Search size={15} /> Search pages <kbd className="ml-auto rounded border border-border bg-muted px-1.5 text-[10px]">Ctrl K</kbd>
        </button>
      </header>

      {searchOpen && (
        <div style={{position:'fixed',inset:0,background:'rgba(0,0,0,0.6)',backdropFilter:'blur(4px)',zIndex:1000,display:'flex',alignItems:'flex-start',justifyContent:'center',paddingTop:'12vh'}} onClick={() => setSearchOpen(false)}>
          <div style={{background:C.surface,border:'1px solid '+C.border,borderRadius:12,width:'90%',maxWidth:520,boxShadow:'0 20px 40px rgba(0,0,0,0.5)',overflow:'hidden'}} onClick={e => e.stopPropagation()}>
            <div style={{display:'flex',alignItems:'center',padding:'16px 20px',borderBottom:'1px solid '+C.border, background: C.card}}>
              <Search size={18} color={C.accent} style={{marginRight:12}} />
              <input 
                ref={searchInputRef}
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Search for pages..." 
                style={{flex:1,background:'transparent',border:'none',color:C.text,fontSize:15,outline:'none'}} 
              />
              <button onClick={() => setSearchOpen(false)} style={{background:'transparent',border:'none',cursor:'pointer',color:C.muted, display: 'flex', alignItems: 'center'}}>
                <X size={18} />
              </button>
            </div>
            <div style={{maxHeight:380,overflowY:'auto',padding:'8px 0'}}>
              {filteredPages.length > 0 ? (
                filteredPages.map(page => (
                  <div 
                    key={page.path}
                    onClick={() => { navigate(page.path); setSearchOpen(false); }}
                    style={{display:'flex',alignItems:'center',padding:'12px 20px',cursor:'pointer',borderBottom:'1px solid transparent', transition: 'background 0.15s'}}
                    onMouseEnter={e => e.currentTarget.style.background = C.accent+'15'}
                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                  >
                    <div style={{width: 32, height: 32, borderRadius: 8, background: C.accent+'22', display: 'flex', alignItems: 'center', justifyContent: 'center', marginRight: 14}}>
                      <FileText size={16} color={C.accent} />
                    </div>
                    <div>
                      <p style={{fontSize:13,fontWeight:600,color:C.text,marginBottom:2}}>{page.label}</p>
                      <p style={{fontSize:11,color:C.muted}}>{page.desc}</p>
                    </div>
                  </div>
                ))
              ) : (
                <div style={{padding:'40px 20px',textAlign:'center'}}>
                  <Search size={24} color={C.muted} style={{marginBottom: 10, opacity: 0.5}} />
                  <p style={{color:C.muted,fontSize:13}}>No pages found matching "{searchQuery}"</p>
                </div>
              )}
            </div>
            <div style={{padding: '10px 20px', background: C.card, borderTop: '1px solid '+C.border, display: 'flex', justifyContent: 'flex-end', fontSize: 10, color: C.muted}}>
              Press Esc to close
            </div>
          </div>
        </div>
      )}
    </>
  );
};
