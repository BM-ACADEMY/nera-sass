import { useCallback, useMemo, useState, useEffect, useLayoutEffect, useSyncExternalStore } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useParams, useLocation } from 'react-router-dom';
import { ConfigProvider, theme } from 'antd';
import { Building2, Globe, Mail, Phone, MapPin, FileText, ShieldCheck, ArrowRight, Lock } from 'lucide-react';
import { STYLE } from './constants/theme.js';
import { pageBrand } from './theme/engine.js';
import { getTheme, subscribeTheme } from './theme/runtime.js';
import { PrivacyPolicy } from './views/PrivacyPolicy.jsx';
import { TermsAndConditions } from './views/TermsAndConditions.jsx';
import { DataDeletion } from './views/DataDeletion.jsx';
import AppSidebar, { SECTIONS as MENU } from './components/layout/AppSidebar.jsx';
import { mySections, hasSection, homePath } from './views/settings/teamPolicy.js';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import WhatsAppNumberPage from './views/whatsapp/WhatsAppNumberPage.jsx';
import { Header } from './components/layout/Header.jsx';
import './components/layout/panel.css';
import NoticesProvider from './components/NoticesProvider.jsx';
import { useAuth, syncCurrentUser } from './hooks/useAuth.js';
import { NOTICE_KEY } from './services/session.js';
import { Dashboard } from './views/Dashboard.jsx';
import { SalesTasksView } from './views/SalesTasksView.jsx';
import { LeadsView } from './views/LeadsView.jsx';
import { InboxView } from './views/InboxView.jsx';
import { CampaignsView } from './views/CampaignsView.jsx';
import TemplatesPage from './components/templates/TemplatesPage.jsx';
import BrainPage from './views/brain/BrainPage.jsx';
import CalendarPage from './views/calendar/CalendarPage.jsx';
import PluginsPage from './views/plugins/PluginsPage.jsx';
import { ReportsView } from './views/ReportsView.jsx';
import { SettingsView } from './views/SettingsView.jsx';
import TeamPage from './views/team/TeamPage.jsx';
import BillingPage from './views/billing/BillingPage.jsx';
import RenewalReminder from './views/billing/RenewalReminder.jsx';
import AnnouncementBanner from './components/announcement/AnnouncementBanner.jsx';
import SupportPage from './views/support/SupportPage.jsx';
import TicketPage from './views/support/TicketPage.jsx';
import SessionsPage from './views/account/SessionsPage.jsx';
import ApiKeysPage from './views/developer/ApiKeysPage.jsx';
import DeliveryLogPage from './views/developer/DeliveryLogPage.jsx';
import UsagePlanPage from './views/developer/UsagePlanPage.jsx';
import ApiDocsPage from './views/developer/ApiDocsPage.jsx';
import { LoginScreen } from './views/auth/LoginScreen.jsx';
import { SetPasswordPage } from './views/auth/SetPasswordPage.jsx';
import { ChangePasswordRequired } from './views/auth/ChangePasswordRequired.jsx';
import { api } from './services/api.js';
import { useWorkspace } from './hooks/useWorkspace.js';
import { lockOf, menuItemOf, pageLocked } from './utils/planAccess.js';
import { PlanAccessContext, usePlanAccess } from './components/plan/PlanAccessContext.js';
import { PlanLocked } from './components/plan/PlanLocked.jsx';
import { isApiOnly, hiddenForWorkspace } from './views/developer/workspaceTypePolicy.js';
import { ApiOnlyContext } from './views/developer/ApiOnlyContext.js';
import { SupportChatContext } from './views/support/SupportChatContext.js';
import SupportChat from './views/support/SupportChat.jsx';
import AssistantChat from './components/assistant/AssistantChat.jsx';
import ApiOnlyDashboard from './views/developer/ApiOnlyDashboard.jsx';





// Sign-in (password, then two-step verification). The previous page may
// leave a notice (session ended, signed out everywhere).
function LoginPage({ login, completeSession, authLoading }) {
  const [notice] = useState(() => sessionStorage.getItem(NOTICE_KEY));
  useEffect(() => { sessionStorage.removeItem(NOTICE_KEY); }, []);
  return <LoginScreen login={login} completeSession={completeSession} authLoading={authLoading} initialNotice={notice} />;
}

import { Toaster } from 'react-hot-toast';
import { Loader } from '@/components/ui/loader';

// /templates, /templates/new, /templates/<template id>
function TemplatesRoute() {
  const { itemId } = useParams();
  // Main buttons (Create template, Next, Submit) in the teal of the rest of the panel.
  return <div className="contents" style={{ '--primary': 'var(--brand-600, #086561)', '--primary-hover': 'var(--brand-hover, color-mix(in oklab, #086561 90%, transparent))', '--primary-text': 'var(--brand-text, #086561)' }}><TemplatesPage itemId={itemId} basePath="/templates" /></div>;
}

// A page this person was not given (Settings > Team sections). The server
// refuses its data too; this says so instead of showing a broken page.
function NoAccess({ home }) {
  const navigate = useNavigate();
  return (
    <div className="p-4 md:p-8">
      <Card className="mx-auto max-w-lg items-center gap-3 px-6 py-12 text-center">
        <Lock className="size-7 text-slate-400" />
        <div className="text-base font-semibold">You don't have access to this page</div>
        <p className="text-sm text-muted-foreground">Ask the workspace Owner to give you access to it in Team.</p>
        <Button variant="outline" onClick={() => navigate(home, { replace: true })}>Go to my workspace</Button>
      </Card>
    </div>
  );
}

// Shows the page only to people with that section (Owners have all) and only
// when the plan includes it. The
// dashboard, the first page after sign-in, sends others to their first page.
function SectionRoute({ user, section, children, sendHome = false }) {
  const sections = mySections(user);
  const { access } = usePlanAccess();
  const { pathname } = useLocation();
  const lock = lockOf(access, section);
  if (hasSection(sections, section)) return lock ? <PlanLocked lock={lock} title={menuItemOf(MENU, pathname)?.label} /> : children;
  const opened = (sections || []).filter((key) => !lockOf(access, key));
  const home = homePath(sections && opened.length ? opened : sections, MENU);
  return sendHome ? <Navigate to={home} replace /> : <NoAccess home={home} />;
}

// Signed out: to the login page. A ticket link from an email or WhatsApp opens that
// ticket after sign-in; every other address starts at the dashboard.
const isTicketPath = (path) => /^\/support\/(tickets\/GN-)?\d+$/i.test(path || '');
function ToLogin() {
  const { pathname } = useLocation();
  return <Navigate to="/login" replace state={isTicketPath(pathname) ? { from: pathname } : null} />;
}
function AfterLogin() {
  const from = useLocation().state?.from;
  return <Navigate to={isTicketPath(from) ? from : '/dashboard'} replace />;
}

// API-only workspaces (Messaging API customers): a sidebar page their menu
// hides sends them to the dashboard. Everyone else: nothing changes. Someone
// without the Dashboard section goes to Templates or Settings instead, so the
// dashboard's own "send home" redirect cannot loop back here.
function WorkspaceTypeGuard({ apiOnly, user, children }) {
  const location = useLocation();
  if (hiddenForWorkspace(location.pathname, MENU, apiOnly)) {
    const sections = mySections(user);
    const home = hasSection(sections, 'dashboard') ? '/dashboard' : hasSection(sections, 'templates') ? '/templates' : '/settings';
    return <Navigate to={home} replace />;
  }
  return children;
}

// WhatsApp Chat, Number and Templates keep their own colours and layout
// (components/layout/panel.css) and do not show the support chat.
const OWN_LOOK = ['/inbox', '/whatsapp', '/templates'];

const ASSISTANT_SUGGESTIONS = ['How many leads this week?', 'Which templates are approved?', 'How much of my plan is used?'];
const askAssistant = (messages) => api.askAssistant(messages);
const openPageLocked = (data) => pageLocked(MENU, window.location.pathname, data.plan_access);

function AppLayout({ user, logout, leadRefresh, setLeadRefresh }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { workspace, failed, reload, retry } = useWorkspace(openPageLocked);
  const planAccess = useMemo(() => ({ access: workspace?.plan_access || null, manage: Boolean(workspace?.permissions?.manage_billing) }), [workspace]);
  const [reminderBusy, setReminderBusy] = useState(true);
  const [chatOpen, setChatOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  // A locked page is the panel's own page, so it has the panel's colours.
  const ownLook = OWN_LOOK.some((path) => pathname === path || pathname.startsWith(`${path}/`)) && !pageLocked(MENU, pathname, workspace?.plan_access);
  useLayoutEffect(() => {
    if (ownLook) return undefined;
    document.documentElement.dataset.panel = 'teal';
    return () => { delete document.documentElement.dataset.panel; };
  }, [ownLook]);
  const supportChat = workspace?.support_chat_enabled && !ownLook;
  // One panel at a time: both open in the same corner.
  const showChat = useCallback((open) => { setChatOpen(open); if (open) setAssistantOpen(false); }, []);
  const openChat = useCallback(() => showChat(true), [showChat]);
  // The assistant's button sits above "Need help?"; WhatsApp Chat does not show it.
  const assistantShown = workspace?.assistant_enabled && pathname !== '/inbox';
  const assistantBottom = supportChat ? 'bottom-16' : 'bottom-4';
  let cornerRoom = '';
  if (supportChat) cornerRoom = 'pb-16';
  if (assistantShown) cornerRoom = supportChat ? 'pb-28' : 'pb-16';
  // Keep the displayed name and role in step with the server (display only;
  // the server checks the role on every request).
  useEffect(() => {
    api.getMe().then(syncCurrentUser).catch(() => {});
  }, []);

  // Mount navigation and routes together from the same tenant response.
  if (!workspace) {
    if (!failed) return <Loader full text="Loading your workspace…" onRetry={retry} />;
    return (
      <div className="flex h-svh items-center justify-center gap-3 p-4 text-sm text-muted-foreground" role="alert">
            Could not load your workspace.
            <button className="text-primary underline" onClick={() => reload()}>Retry</button>
            <button onClick={logout}>Sign out</button>
      </div>
    );
  }
  const apiOnly = isApiOnly(workspace);
  const handleLeadClick = (lead) => {
    navigate('/inbox', { state: { leadId: lead.id } });
  };
  return (
    <>
      <style>{STYLE}</style>
      <Toaster position="top-right" containerStyle={{ zIndex: 999999 }} toastOptions={{ style: { background: '#1e293b', color: '#e2e8f0', border: '1px solid #334155' } }} />
      {/* Same shell as the admin panel: shadcn sidebar + inset with a sticky top bar. */}
      <ApiOnlyContext.Provider value={apiOnly}>
      <PlanAccessContext.Provider value={planAccess}>
      <SupportChatContext.Provider value={workspace.support_chat_enabled ? openChat : null}>
      <SidebarProvider className="h-svh overflow-hidden">
        <AppSidebar workspace={workspace} onLogout={logout} />
        <NoticesProvider>
        <SidebarInset className="min-w-0 overflow-hidden">
          <Header />
          {/* Room below the last row, so the corner buttons cover nothing. */}
          <div className={`min-h-0 flex-1 overflow-y-auto bg-background ${cornerRoom}`}>
            <WorkspaceTypeGuard apiOnly={apiOnly} user={user}>
            <div key={pathname.split('/')[1]} className={ownLook ? 'h-full' : 'page-enter'}>
            <Routes>
              {/* Only the pages in the sidebar (and Settings and Billing in the profile menu).
                  Any other address, typed or old, goes to the dashboard. */}
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              {/* API only workspaces get their own dashboard: API usage and shortcuts, no leads. */}
              <Route path="/dashboard" element={<SectionRoute user={user} section="dashboard" sendHome>{apiOnly ? <ApiOnlyDashboard workspace={workspace} /> : <Dashboard />}</SectionRoute>} />
              <Route path="/leads" element={<SectionRoute user={user} section="leads"><LeadsView onLeadClick={handleLeadClick} refreshTrigger={leadRefresh} /></SectionRoute>} />
              <Route path="/sales-tasks" element={<SectionRoute user={user} section="sales_tasks"><SalesTasksView /></SectionRoute>} />
              <Route path="/inbox" element={<SectionRoute user={user} section="inbox"><InboxView supportNumber={workspace.support_number} /></SectionRoute>} />
              {/* Connecting the WhatsApp number is for Owners. */}
              <Route path="/whatsapp" element={user?.role === 'owner' ? <WhatsAppNumberPage /> : <NoAccess home={homePath(mySections(user), MENU)} />} />
              <Route path="/templates/:itemId?" element={<SectionRoute user={user} section="templates"><TemplatesRoute /></SectionRoute>} />
              <Route path="/campaigns" element={<SectionRoute user={user} section="campaigns"><CampaignsView /></SectionRoute>} />
              <Route path="/calendar" element={<SectionRoute user={user} section="plugins"><CalendarPage /></SectionRoute>} />
              <Route path="/plugins" element={<SectionRoute user={user} section="plugins"><PluginsPage /></SectionRoute>} />
              <Route path="/brain" element={<SectionRoute user={user} section="ai_brain"><BrainPage /></SectionRoute>} />
              <Route path="/reports" element={<SectionRoute user={user} section="reports"><ReportsView /></SectionRoute>} />
              <Route path="/team" element={<TeamPage />} />
              {/* Team used to be a Settings section: old links keep working. */}
              <Route path="/settings/team" element={<Navigate to="/team" replace />} />
              <Route path="/settings/:section?" element={<SettingsView />} />
              {/* Billing: Owners pay, Admins can look; not for Staff. */}
              {/* API only workspaces have no app plan: their plan is on Developer → Usage & Plan. */}
              <Route path="/billing" element={apiOnly ? <Navigate to="/developer/usage" replace /> : user?.role === 'staff' ? <NoAccess home={homePath(mySections(user), MENU)} /> : <BillingPage />} />
              <Route path="/support" element={<SupportPage />} />
              <Route path="/support/tickets/:ticketNo" element={<TicketPage />} />
              {/* Links in older ticket emails carry the plain id. */}
              <Route path="/support/:ticketNo" element={<TicketPage />} />
              <Route path="/account/sessions" element={<SessionsPage />} />
              {/* Developer (Messaging API): API keys are for Owners (api_keys.manage); the server checks again. */}
              <Route path="/developer/api-keys" element={user?.role === 'owner' ? <ApiKeysPage /> : <NoAccess home={homePath(mySections(user), MENU)} />} />
              <Route path="/developer/delivery-log" element={user?.role === 'owner' ? <DeliveryLogPage /> : <NoAccess home={homePath(mySections(user), MENU)} />} />
              <Route path="/developer/usage" element={user?.role === 'owner' ? <UsagePlanPage workspace={workspace} /> : <NoAccess home={homePath(mySections(user), MENU)} />} />
              <Route path="/developer/docs" element={<ApiDocsPage />} />
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
            </div>
            </WorkspaceTypeGuard>
          </div>
        </SidebarInset>
        </NoticesProvider>
        {workspace.permissions?.manage_billing && <RenewalReminder tenantId={workspace.tenant.id ?? user.tenant_id} user={user} onBusy={setReminderBusy} />}
        <AnnouncementBanner waiting={Boolean(workspace.permissions?.manage_billing) && reminderBusy} />
      </SidebarProvider>
      {supportChat && <SupportChat open={chatOpen} onOpenChange={showChat} />}
      {assistantShown && (
        <AssistantChat ask={askAssistant} suggestions={ASSISTANT_SUGGESTIONS} open={assistantOpen} bottom={assistantBottom}
          onOpenChange={(open) => { setAssistantOpen(open); if (open) setChatOpen(false); }} />
      )}
      </SupportChatContext.Provider>
      </PlanAccessContext.Provider>
      </ApiOnlyContext.Provider>
    </>
  );
}

// antd needs real colours, not CSS variables. `brand` is null while the theme
// leaves the page alone (theme/engine.js).
const antdBrand = (brand) => (brand ? {
  token: { colorPrimary: brand.color, colorPrimaryHover: brand.hover, colorLink: brand.text },
  components: {
    Button: { primaryColor: brand.foreground },
    Radio: { colorPrimary: brand.text, colorPrimaryHover: brand.text },
    Tabs: { inkBarColor: brand.color },
    Menu: { itemSelectedBg: brand.tint, itemSelectedColor: brand.text },
    Input: { activeShadow: `0 0 0 3px ${brand.text}26` },
    Select: { optionSelectedBg: brand.tint },
  },
} : { token: {}, components: {} });

export default function App() {
  const brand = antdBrand(pageBrand(useSyncExternalStore(subscribeTheme, getTheme)));
  const { user, login, logout, completeSession, loading: authLoading, error: authError } = useAuth();
  const [selectedLead, setSelectedLead] = useState(null);
  const [leadRefresh, setLeadRefresh] = useState(0);

  return (
    <ConfigProvider 
      // antd styled like the admin panel's shadcn/ui (slate + blue, Inter).
      theme={{
        token: {
          colorPrimary: '#2563eb',
          colorInfo: '#2563eb',
          colorSuccess: '#16a34a',
          colorWarning: '#d97706',
          colorError: '#ef4444',
          colorText: '#1e293b',
          colorTextSecondary: '#64748b',
          colorTextTertiary: '#94a3b8',
          colorBorder: '#e2e8f0',
          colorBorderSecondary: '#e2e8f0',
          colorBgLayout: '#f8fafc',
          colorFillAlter: '#f8fafc',
          fontFamily: "'Inter', system-ui, sans-serif",
          fontSize: 14,
          borderRadius: 8,
          borderRadiusLG: 12,
          controlHeight: 36,
          boxShadowTertiary: '0 1px 2px 0 rgb(0 0 0 / 0.05)',
          ...brand.token,
        },
        components: {
          Card: { headerFontSize: 15, paddingLG: 20 },
          Table: { headerBg: '#f8fafc', headerColor: '#475569', headerSplitColor: 'transparent', rowHoverBg: '#f8fafc', borderColor: '#e2e8f0' },
          Button: { fontWeight: 500, primaryShadow: 'none', defaultShadow: 'none', dangerShadow: 'none', ...brand.components.Button },
          Modal: { titleFontSize: 17 },
          Tabs: { itemSelectedColor: '#0f172a', inkBarColor: '#2563eb', titleFontSize: 14, ...brand.components.Tabs },
          Menu: { itemSelectedBg: '#eff6ff', itemSelectedColor: '#1d4ed8', ...brand.components.Menu },
          Input: { activeShadow: '0 0 0 3px rgb(37 99 235 / 0.15)', ...brand.components.Input },
          Radio: { ...brand.components.Radio },
          Select: { optionSelectedBg: '#eff6ff', ...brand.components.Select },
        },
      }}
    >
      <BrowserRouter>
        <Routes>
          <Route path="/privacy-policy" element={<PrivacyPolicy />} />
          <Route path="/terms-and-conditions" element={<TermsAndConditions />} />
          <Route path="/data-deletion" element={<DataDeletion />} />
          {/* One-time links (password set/reset, invitations): open whether signed in or not. */}
          <Route path="/reset-password/:token" element={<SetPasswordPage mode="reset" />} />
          <Route path="/invite/:token" element={<SetPasswordPage mode="invite" />} />
          <Route
            path="/login"
            element={
              user ? (
                <AfterLogin />
              ) : (
                <LoginPage login={login} completeSession={completeSession} authLoading={authLoading} authError={authError} />
              )
            }
          />
          <Route
            path="*"
            element={
              // On a temporary password (Settings > Team): nothing else until it is changed.
              user?.must_change_password ? (
                <ChangePasswordRequired user={user} onSignOut={logout} />
              ) : user ? (
                <AppLayout
                  key={JSON.stringify([user.tenant_id, user.id, user.role, user.sections])}
                  user={user}
                  logout={logout}
                  leadRefresh={leadRefresh}
                  setLeadRefresh={setLeadRefresh}
                />
              ) : (
                <ToLogin />
              )
            }
          />
        </Routes>
      </BrowserRouter>
    </ConfigProvider>
  );
}
