import React, { useState, useEffect, useRef } from 'react';
import { toast } from 'sonner';
import {
  FiSearch,
  FiPlus
} from 'react-icons/fi';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import CreateTenantModal from '../components/CreateTenantModal';
import WorkspaceDetail from '../components/workspaces/WorkspaceDetail';
import SendToClientDialog from '../components/workspaces/SendToClientDialog';
import TenantsList from '../components/TenantsList';
import UsersPage from '../components/users/UsersPage';
import AppSidebar from '../components/AppSidebar';
import PageBreadcrumbs from '../components/PageBreadcrumbs';
import { CampaignsIcon, NumbersIcon, PaymentsIcon, PlansIcon, AnnouncementsIcon, ReportsIcon, SupportIcon, TemplatesIcon, UsageIcon, UsersIcon, WaitlistIcon, WorkflowIcon, WorkspacesIcon } from '../components/NavIcons';
import InboxPage from './InboxPage';
import StatsCards from '../components/StatsCards';
import ClientsManagement from '../components/ClientsManagement';
import WorkflowLogsView from '../components/WorkflowLogsView';
import OpenRouterUsage from '../components/OpenRouterUsage';
import FounderReportsView from '../components/FounderReportsView';
import WaitlistView from '../components/WaitlistView';
import SupportTicketsView from '../components/support/SupportTicketsView';
import TicketDetail from '../components/support/TicketDetail';
import AdminSettingsView from '../components/AdminSettingsView';
import TemplatesPage from '../components/templates/TemplatesPage';
import CampaignsPage from '../components/campaigns/CampaignsPage';
import CustomizationPage from '../components/customization/CustomizationPage';
import PaymentsPage from '../components/payments/PaymentsPage';
import PlansPage from '../components/plans/PlansPage';
import AnnouncementsPage from '../components/announcements/AnnouncementsPage';
import axiosClient from '../api/axiosClient';
import { useLiveRefresh } from '../api/realtime';
import { lockNow, useLockState } from '../api/appLock';
import { signOut } from '../api/signOut';
import AppLockDialog from '../components/applock/AppLockDialog';
import { useNavCounts } from '../api/navCounts';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { Separator } from '@/components/ui/separator';
import { SidebarInset, SidebarProvider, SidebarTrigger, useSidebar } from '@/components/ui/sidebar';
import { cn } from '@/lib/utils';
import { ErrorCard, Page, PageHeader, Panel, SearchBox } from '../components/layout/PageKit';
import PageSearch from '../components/layout/PageSearch';
import NotificationBell from '../components/layout/NotificationBell';
import '../components/layout/panel.css';
import AttentionList from '../components/AttentionList';
import AssistantChat from '../components/assistant/AssistantChat';

const ASSISTANT_SUGGESTIONS = ['How many workspaces are active?', 'How many new signups this week?', 'How many support tickets are open?'];
const askAssistant = async (messages) => {
  try {
    return (await axiosClient.post('/admin/assistant/ask', { messages })).data.reply;
  } catch (err) {
    throw new Error(err.response?.data?.error || 'Getnera AI could not answer. Please try again.', { cause: err });
  }
};

// Each sidebar section has its own URL (/dashboard/<slug>) so the address bar
// follows the section and a refresh stays on it.
const TAB_SLUGS = {
  inbox: 'whatsapp-inbox',
  tenants: 'workspaces',
  clients: 'whatsapp-numbers',
  templates: 'templates',
  campaigns: 'campaigns',
  workflows: 'workflow-logs',
  'founder-reports': 'founder-reports',
  payments: 'payments',
  plans: 'plans-prices',
  usages: 'usages',
  waitlist: 'waitlist',
  announcements: 'announcements',
  support: 'support-tickets',
  users: 'users',
  settings: 'settings',
  customization: 'customization',
};
const TAB_BY_SLUG = Object.fromEntries(Object.entries(TAB_SLUGS).map(([key, slug]) => [slug, key]));

// While the WhatsApp inbox is open the sidebar folds to icons, giving the chat
// the room; leaving the inbox restores what the admin had before.
const FoldSidebarWhile = ({ active }) => {
  const { open, setOpen, isMobile } = useSidebar();
  const before = React.useRef(null);
  useEffect(() => {
    if (isMobile) return undefined;
    if (active) {
      if (before.current === null) before.current = open;
      setOpen(false);
    } else if (before.current !== null) {
      setOpen(before.current);
      before.current = null;
    }
    return undefined;
  }, [active, isMobile]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
};

const Dashboard = () => {
  const navigate = useNavigate();
  const { tab: tabSlug, itemId } = useParams();
  // /dashboard/workspaces/<id> opens one workspace's detail page.
  const detailTenantId = tabSlug === TAB_SLUGS.tenants && itemId ? Number(itemId) : null;
  const [detailRefresh, setDetailRefresh] = useState(0);
  const activeTab = TAB_BY_SLUG[tabSlug] || 'tenants'; // 'tenants' | 'clients' | 'workflows' | 'founder-reports' | 'users' | 'settings'
  // Set by a page with unsaved changes (Customization): asks before leaving it.
  const leaveGuard = useRef(null);
  const leave = (proceed) => (leaveGuard.current ? leaveGuard.current(proceed) : proceed());
  const setActiveTab = (key) => navigate(`/dashboard/${TAB_SLUGS[key]}`);
  const [users, setUsers] = useState([]);
  const [tenants, setTenants] = useState([]);
  const [tenantsError, setTenantsError] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [userProfile, setUserProfile] = useState(null);
  const [permissions, setPermissions] = useState({});
  const [assistantOn, setAssistantOn] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Modals
  const [isTenantModalOpen, setIsTenantModalOpen] = useState(false);
  const [sendToClientId, setSendToClientId] = useState(null); // "Send to client" dialog

  const [suspendModalTenant, setSuspendModalTenant] = useState(null);
  const [suspendReason, setSuspendReason] = useState('');
  const [isSuspending, setIsSuspending] = useState(false);

  const fetchTenants = async () => {
    try {
      const res = await axiosClient.get('/admin/tenants');
      setTenants(res.data?.tenants || []);
      setTenantsError('');
    } catch (err) {
      setTenantsError(err.response?.data?.error || 'Check your connection and try again.');
    }
  };

  const fetchUsers = async () => {
    try {
      const res = await axiosClient.get('/admin/users');
      setUsers(res.data?.users || []);
    } catch (err) {
      console.error('Failed to fetch users', err);
    }
  };

  const fetchProfile = async () => {
    try {
      const res = await axiosClient.get('/admin/me');
      setUserProfile(res.data?.user || null);
      setPermissions(res.data?.permissions || {});
      setAssistantOn(Boolean(res.data?.assistant_enabled));
    } catch (err) {
      console.error('Failed to fetch admin profile', err);
    }
  };

  const reloadAll = async () => {
    setLoading(true);
    await Promise.all([fetchProfile(), fetchTenants(), fetchUsers()]);
    setLoading(false);
  };

  useEffect(() => {
    reloadAll();
  }, []);

  // Live updates: any audited change by anyone, or coming back to this tab,
  // reloads the workspaces, users and an open workspace detail page.
  useLiveRefresh(() => {
    fetchTenants();
    fetchUsers();
    setDetailRefresh((n) => n + 1);
  });

  // Teal everywhere except WhatsApp Chat (panel.css).
  useEffect(() => {
    if (activeTab === 'inbox') return undefined;
    document.documentElement.dataset.panel = 'teal';
    return () => { delete document.documentElement.dataset.panel; };
  }, [activeTab]);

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

  const canInbox = Boolean(permissions['platform.inbox']);
  const canCampaigns = Boolean(permissions['platform.campaigns']);
  const canBilling = Boolean(permissions['platform.billing.view']);
  const canAnnounce = Boolean(permissions['platform.announcements.manage']);
  const canCustomize = Boolean(permissions['platform.appearance.manage']);
  const canSendToClient = Boolean(permissions['platform.users.manage']);

  const canSupport = Boolean(permissions['platform.support']);
  // Numbers and dots of the sidebar.
  const nav = useNavCounts(activeTab, Boolean(userProfile));

  const handleLogout = () => {
    signOut();
    navigate('/login');
  };
  const appLock = useLockState();
  const [lockOpen, setLockOpen] = useState(false);
  const handleLockNow = () => lockNow().catch((err) => toast.error(err.response?.data?.error || 'Could not lock. Please try again.'));

  // Tenant Lifecycle Actions
  const handleConfirmSuspend = async () => {
    if (!suspendModalTenant) return;
    if (!suspendReason.trim()) {
      toast.error('Please enter a reason for suspension');
      return;
    }
    setIsSuspending(true);
    try {
      await axiosClient.post(`/admin/tenants/${suspendModalTenant.id}/suspend`, { reason: suspendReason.trim() });
      toast.success(`Workspace "${suspendModalTenant.name}" has been suspended`);
      setSuspendModalTenant(null);
      setSuspendReason('');
      fetchTenants();
      setDetailRefresh((n) => n + 1);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to suspend workspace');
    } finally {
      setIsSuspending(false);
    }
  };

  const handleReinstate = async (tenant) => {
    try {
      await axiosClient.post(`/admin/tenants/${tenant.id}/reinstate`);
      toast.success(`Workspace "${tenant.name}" has been reinstated`);
      fetchTenants();
      setDetailRefresh((n) => n + 1);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to reinstate workspace');
    }
  };

  // Filtering

  const filteredTenants = tenants.filter((tenant) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return [tenant.name, tenant.brand?.name, tenant.owner?.name, tenant.owner?.email, tenant.brand?.whatsapp_number]
      .some(field => String(field || '').toLowerCase().includes(q));
  });

  // Sidebar sections; account settings open from the profile menu. `hidden`
  // pages stay listed here so the breadcrumbs can still name them.
  const canViewUsage = Boolean(permissions['platform.openrouter.view']);
  const pageSections = [
    {
      label: 'Customers',
      items: [
        { key: 'tenants', icon: WorkspacesIcon, label: 'Workspaces', desc: 'Every customer workspace, its owner and status' },
        { key: 'support', icon: SupportIcon, label: 'Support Tickets', desc: 'Customer tickets, replies and chatbot results', badge: nav.counts.support, badgeText: 'open tickets', hidden: !canSupport },
        { key: 'announcements', icon: AnnouncementsIcon, label: 'Announcements', desc: 'Banners shown to customers in their panel', hidden: !canAnnounce },
      ],
    },
    {
      label: 'WhatsApp',
      items: [
        { key: 'clients', icon: NumbersIcon, label: 'WhatsApp Numbers', desc: 'Meta accounts, numbers and which workspace uses them' },
        { key: 'templates', icon: TemplatesIcon, label: 'Templates', desc: 'Getnera and client message templates' },
        { key: 'campaigns', icon: CampaignsIcon, label: 'Campaigns', desc: 'Bulk messages from the Getnera number', hidden: !canCampaigns },
        { key: 'inbox', label: 'WhatsApp Chat', desc: 'Chats on the Getnera number', whatsapp: true, badge: nav.counts.inbox, badgeText: 'unread chats', hidden: !canInbox },
      ],
    },
    { label: 'Billing', items: [{ key: 'payments', icon: PaymentsIcon, label: 'Payments', desc: 'Razorpay payments of every workspace', dot: nav.dots.payments, badgeText: 'new payments', hidden: !canBilling }, { key: 'plans', icon: PlansIcon, label: 'Plans & prices', desc: 'Prices and limits of the full app and the Messaging API', hidden: !canBilling }] },
    { label: 'Usages', items: [{ key: 'usages', icon: UsageIcon, label: 'OpenRouter', desc: 'AI balance, spend and replies', hidden: !canViewUsage }] },
    {
      label: 'Insights',
      items: [
        { key: 'founder-reports', icon: ReportsIcon, label: 'Founder Reports', desc: 'Platform totals and daily reports' },
        { key: 'waitlist', icon: WaitlistIcon, label: 'Waitlist', desc: 'Sign-ups from getnera.in', dot: nav.dots.waitlist, badgeText: 'new sign-ups' },
        { key: 'workflows', icon: WorkflowIcon, label: 'Workflow Logs', desc: 'n8n workflows and their runs' },
      ],
    },
    { label: 'Team', items: [{ key: 'users', icon: UsersIcon, label: 'Users & Team', desc: 'Team members, invitations and customer logins' }] },
  ];
  const menuSections = pageSections.map((section) => ({ ...section, items: section.items.filter((item) => !item.hidden) }));

  const searchPages = [
    ...menuSections.flatMap(({ items }) => items.map(({ key, label, desc }) => ({ path: `/dashboard/${TAB_SLUGS[key]}`, label, desc }))),
    { path: '/dashboard/settings', label: 'Settings', desc: 'Profile, two-step verification, password and sessions' },
  ];

  // Name of the item opened inside a section (/dashboard/<slug>/<itemId>).
  const getItemLabel = () => {
    if (!itemId) return null;
    switch (activeTab) {
      case 'tenants': return tenants.find((tenant) => tenant.id === detailTenantId)?.name || 'Workspace details';
      case 'support': return 'Ticket';
      case 'templates': return itemId === 'new' ? 'New template' : 'Edit template';
      case 'campaigns': return itemId === 'new' ? 'New campaign' : null;
      case 'settings': return ({ profile: 'Profile', 'two-step': 'Two-step verification', password: 'Password & sessions', sessions: 'My sessions', system: 'System' })[itemId] || null;
      default: return null;
    }
  };

  const getBreadcrumbs = () => {
    const section = pageSections.find(({ items }) => items.some((item) => item.key === activeTab));
    const pageLabel = section?.items.find((item) => item.key === activeTab).label || (activeTab === 'customization' ? 'Customization' : 'Settings');
    const itemLabel = getItemLabel();
    return [
      ...(section ? [{ label: section.label }] : []),
      { label: pageLabel, to: `/dashboard/${TAB_SLUGS[activeTab]}` },
      ...(itemLabel ? [{ label: itemLabel }] : []),
    ];
  };

  // /dashboard or an unknown section: land on Workspaces with a real URL.
  if (!TAB_BY_SLUG[tabSlug]) return <Navigate to={`/dashboard/${TAB_SLUGS.tenants}`} replace />;

  return (
    <SidebarProvider>
      <FoldSidebarWhile active={activeTab === 'inbox'} />
      <AppSidebar
        sections={menuSections}
        activeTab={activeTab}
        onSelect={(key) => leave(() => { setActiveTab(key); setSearchQuery(''); })}
        onOpenSettings={(section) => leave(() => navigate(`/dashboard/${TAB_SLUGS.settings}${section ? `/${section}` : ''}`))}
        onOpenCustomization={canCustomize ? () => activeTab !== 'customization' && setActiveTab('customization') : null}
        workspaceCount={tenants.length}
        userCount={users.length}
        userProfile={userProfile}
        onOpenAppLock={() => setLockOpen(true)}
        onLockNow={appLock?.enabled ? () => leave(handleLockNow) : null}
        onLogout={() => leave(handleLogout)}
      />

      <SidebarInset>
        <header className="sticky top-0 z-10 flex h-16 shrink-0 items-center gap-2 border-b border-border bg-card px-4 md:px-6">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mr-2 data-[orientation=vertical]:h-4" />
          <PageBreadcrumbs items={getBreadcrumbs()} />

          <button type="button" onClick={() => setSearchOpen(true)} aria-label="Search pages" aria-haspopup="dialog"
            className="ml-auto flex size-10 shrink-0 cursor-pointer items-center justify-center gap-2.5 rounded-lg border border-border bg-background text-sm text-muted-foreground outline-none transition-[width,background-color,border-color,color] duration-300 ease-out hover:border-slate-300 hover:bg-card hover:text-slate-700 focus-visible:ring-2 focus-visible:ring-[color:var(--brand-600,var(--color-teal-600))] motion-reduce:transition-none lg:w-60 lg:justify-start lg:px-3 lg:hover:w-72 lg:focus-visible:w-72">
            <FiSearch className="size-4 shrink-0" />
            <span className="hidden whitespace-nowrap lg:inline">Search pages</span>
            <kbd className="ml-auto hidden shrink-0 rounded border border-border bg-muted px-1.5 py-0.5 font-sans text-[11px] lg:inline">Ctrl K</kbd>
          </button>
          {userProfile && <NotificationBell key={`${userProfile.id}-${canSupport}`} userId={userProfile.id} canSupport={canSupport} onOpen={(path) => leave(() => navigate(path))} />}
          <PageSearch open={searchOpen} onOpenChange={setSearchOpen} pages={searchPages} onPick={(path) => { setSearchOpen(false); leave(() => { setSearchQuery(''); navigate(path); }); }} />
        </header>

        {activeTab === 'inbox' && (
          <div className="h-[calc(100svh-4rem)] min-h-0">
            {canInbox
              ? <InboxPage embedded conversationId={itemId} basePath={`/dashboard/${TAB_SLUGS.inbox}`} />
              : <div className="p-8 text-sm text-muted-foreground">You do not have access to the WhatsApp inbox.</div>}
          </div>
        )}

        <Page key={activeTab} className={cn('page-enter flex-1', activeTab === 'inbox' && 'hidden', assistantOn && 'pb-20 sm:pb-20 xl:pb-20')}>
          {activeTab === 'tenants' && detailTenantId && (
            <WorkspaceDetail
              tenantId={detailTenantId}
              refreshKey={detailRefresh}
              onSuspend={(tenant) => { setSuspendModalTenant(tenant); setSuspendReason(''); }}
              onReinstate={handleReinstate}
              onSendToClient={canSendToClient ? (tenant) => setSendToClientId(tenant.id) : null}
            />
          )}

          {activeTab === 'tenants' && !detailTenantId && (
            <>
              <PageHeader title="Workspaces" text="Every customer workspace on Getnera.">
                <Button onClick={() => setIsTenantModalOpen(true)}><FiPlus /> Provision workspace</Button>
              </PageHeader>

              {tenantsError && !tenants.length ? (
                <ErrorCard title="Could not load the workspaces" error={tenantsError} onRetry={reloadAll} />
              ) : (
                <>
                  <StatsCards users={users} tenants={tenants} loading={loading && !tenants.length} />
                  <AttentionList onOpenWorkspace={(id) => navigate(`/dashboard/${TAB_SLUGS.tenants}/${id}`)} />
                  <Panel
                    title="All workspaces"
                    text={loading && !tenants.length ? 'Loading' : `${filteredTenants.length} of ${tenants.length} shown`}
                    action={<SearchBox value={searchQuery} onChange={setSearchQuery} label="Search name, owner or number" />}
                  >
                    <div className="mt-4 overflow-hidden rounded-b-2xl border-t border-border">
                      <TenantsList
                        tenants={filteredTenants}
                        loading={loading}
                        emptyText={searchQuery.trim() ? 'No workspace matches this search' : 'No workspaces yet'}
                        onConfigureWhatsApp={(tenant) => navigate(`/dashboard/${TAB_SLUGS.clients}?workspace=${tenant.id}`)}
                        onSuspendTenant={(tenant) => { setSuspendModalTenant(tenant); setSuspendReason(''); }}
                        onReinstateTenant={handleReinstate}
                        onViewTenant={(tenant) => navigate(`/dashboard/${TAB_SLUGS.tenants}/${tenant.id}`)}
                        onSendToClient={canSendToClient ? (tenant) => setSendToClientId(tenant.id) : null}
                      />
                    </div>
                  </Panel>
                </>
              )}
            </>
          )}

          {activeTab === 'users' && <UsersPage currentUser={userProfile} permissions={permissions} onChanged={fetchUsers} />}

          {activeTab === 'clients' && <ClientsManagement />}

          {activeTab === 'workflows' && <WorkflowLogsView />}

          {activeTab === 'founder-reports' && <FounderReportsView />}
          {activeTab === 'usages' && (canViewUsage ? <OpenRouterUsage /> : userProfile && <p>Founder access required.</p>)}
          {activeTab === 'waitlist' && <WaitlistView canRecord={Boolean(permissions['platform.billing.manage'])} />}

          {activeTab === 'support' && canSupport && (itemId
            ? <TicketDetail key={itemId} ticketId={itemId} onBack={() => navigate(`/dashboard/${TAB_SLUGS.support}`)} />
            : <SupportTicketsView onOpen={(id) => navigate(`/dashboard/${TAB_SLUGS.support}/${id}`)} />)}
          {activeTab === 'templates' && <TemplatesPage itemId={itemId} basePath={`/dashboard/${TAB_SLUGS.templates}`} canManage={Boolean(permissions['platform.meta'])} />}
          {activeTab === 'campaigns' && (canCampaigns
            ? <CampaignsPage itemId={itemId} basePath={`/dashboard/${TAB_SLUGS.campaigns}`} />
            : userProfile && <p className="text-sm text-muted-foreground">You do not have access to campaigns.</p>)}
          {activeTab === 'payments' && (canBilling
            ? <PaymentsPage tenants={tenants} refreshKey={detailRefresh} />
            : userProfile && <p className="text-sm text-muted-foreground">You do not have access to payments.</p>)}
          {activeTab === 'plans' && (canBilling
            ? <PlansPage canManage={Boolean(permissions['platform.billing.manage'])} />
            : userProfile && <p className="text-sm text-muted-foreground">You do not have access to plans.</p>)}
          {activeTab === 'announcements' && (canAnnounce
            ? <AnnouncementsPage />
            : userProfile && <p className="text-sm text-muted-foreground">Founder access required.</p>)}
          {activeTab === 'customization' && (canCustomize
            ? <CustomizationPage guardRef={leaveGuard} />
            : userProfile && <p className="text-sm text-muted-foreground">Founder access required.</p>)}
          {activeTab === 'settings' && <AdminSettingsView userProfile={userProfile} section={itemId} permissions={permissions} onProfileChanged={fetchProfile} />}
        </Page>
      </SidebarInset>

      {/* In WhatsApp Chat the button stays above the Send button and the 24-hour notice. */}
      {assistantOn && (
        <AssistantChat ask={askAssistant} suggestions={ASSISTANT_SUGGESTIONS} open={assistantOpen} onOpenChange={setAssistantOpen}
          bottom={activeTab === 'inbox' ? 'bottom-40' : 'bottom-4'} />
      )}

      {lockOpen && <AppLockDialog onClose={() => setLockOpen(false)} />}

      {/* Provision Workspace Modal */}
      <Dialog open={isTenantModalOpen} onOpenChange={setIsTenantModalOpen}>
        <DialogContent className="sm:max-w-[640px]">
          <DialogTitle className="sr-only">Provision Workspace</DialogTitle>
          <CreateTenantModal
            onTenantCreated={() => { setIsTenantModalOpen(false); fetchTenants(); fetchUsers(); }}
            onCancel={() => setIsTenantModalOpen(false)}
            onSendToClient={canSendToClient ? (tenantId) => { setIsTenantModalOpen(false); fetchTenants(); fetchUsers(); setSendToClientId(tenantId); } : null}
          />
        </DialogContent>
      </Dialog>

      <SendToClientDialog
        open={sendToClientId != null}
        onOpenChange={(open) => !open && setSendToClientId(null)}
        tenantId={sendToClientId}
      />

      {/* Suspend Tenant Modal */}
      <Dialog open={Boolean(suspendModalTenant)} onOpenChange={(open) => !open && setSuspendModalTenant(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Suspend Workspace: {suspendModalTenant?.name}</DialogTitle>
            <DialogDescription>
              Suspension blocks all customer logins for this workspace while safely retaining all leads, conversations and settings.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor="suspend-reason" className="text-[12.5px] font-semibold">Reason for suspension:</Label>
            <Textarea
              id="suspend-reason"
              rows={3}
              placeholder="e.g. Non-payment beyond grace period / Terms violation"
              value={suspendReason}
              onChange={(e) => setSuspendReason(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSuspendModalTenant(null)}>Cancel</Button>
            <Button variant="destructive" onClick={handleConfirmSuspend} disabled={isSuspending}>
              {isSuspending && <Spinner />} Confirm Suspension
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SidebarProvider>
  );
};

export default Dashboard;
