import { useEffect, useSyncExternalStore } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { io as socketIO } from 'socket.io-client';
import { FiSettings, FiLogOut, FiMoreVertical, FiCreditCard, FiMonitor } from 'react-icons/fi';
import { FaWhatsapp } from 'react-icons/fa';
import { IoSparklesOutline } from 'react-icons/io5';
import getneraLogo from '../../assets/gn-logo-light.png';
import {
  BrainIcon, CalendarIcon, CampaignsIcon, DashboardIcon, DeliveryIcon, DocsIcon, KeysIcon, LeadsIcon, NumbersIcon,
  PluginsIcon, ReportsIcon, SupportIcon, TasksIcon, TemplatesIcon, UsageIcon, UsersIcon,
} from './NavIcons.jsx';
import { api } from '../../services/api.js';
import { roleLabel } from '../../views/settings/settingsPolicy.js';
import { canSeeTeam, menuSections, mySections, hasSection } from '../../views/settings/teamPolicy.js';
import { canSeeDeveloper } from '../../views/developer/developerPolicy.js';
import { useApiOnly } from '../../views/developer/ApiOnlyContext.js';
import { menuForWorkspace } from '../../views/developer/workspaceTypePolicy.js';
import { useAuth } from '../../hooks/useAuth.js';
import { useNavCounts } from '../../hooks/useNavCounts.js';
import { getLogo, setEffectsOff, subscribeTheme } from '../../theme/runtime.js';
import SidebarLogo from '../../theme/SidebarLogo.jsx';
import NavBadge from '../../theme/NavBadge.jsx';
import SeasonalEffect, { useActiveEffect, useEffectsOff } from '../../theme/SeasonalEffect.jsx';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader,
  SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarRail, useSidebar,
} from '@/components/ui/sidebar';

// The customer panel menu, in the same sections and look as the admin panel.
// Settings, Billing and sign-out live in the profile menu at the bottom.
// `section`: shown only to people given that section (Owners have all);
// `page`: its number or dot in GET /api/nav/counts.
// `permission`: shown only with that GET /api/tenant permission flag.
export const SECTIONS = [
  { label: 'Overview', items: [{ path: '/dashboard', icon: DashboardIcon, label: 'Dashboard', section: 'dashboard' }] },
  {
    label: 'Sales',
    items: [
      { path: '/leads', icon: LeadsIcon, label: 'Leads', section: 'leads' },
      { path: '/sales-tasks', icon: TasksIcon, label: 'Sales Task', page: 'tasks', badgeText: 'unread tasks', section: 'sales_tasks' },
    ],
  },
  // Only for people who may see the team (GET /api/tenant permissions.view_team).
  { label: 'Workspace', items: [{ path: '/team', icon: UsersIcon, label: 'Team', permission: 'view_team' }] },
  {
    label: 'WhatsApp',
    items: [
      { path: '/inbox', label: 'WhatsApp Chat', whatsapp: true, page: 'inbox', badgeText: 'unread chats', section: 'inbox' },
      // Connecting the number is for Owners.
      { path: '/whatsapp', icon: NumbersIcon, label: 'WhatsApp Number', permission: 'manage_whatsapp' },
      { path: '/templates', icon: TemplatesIcon, label: 'Templates', page: 'templates', badgeText: 'newly reviewed templates', section: 'templates' },
      { path: '/campaigns', icon: CampaignsIcon, label: 'Campaigns', section: 'campaigns' },
    ],
  },
  { label: 'AI', items: [{ path: '/brain', icon: BrainIcon, label: 'AI Brain', section: 'ai_brain' }] },
  {
    label: 'Plugins',
    items: [
      { path: '/plugins', icon: PluginsIcon, label: 'Plugins', section: 'plugins' },
      { path: '/calendar', icon: CalendarIcon, label: 'Calendar', section: 'plugins' },
    ],
  },
  { label: 'Insights', items: [{ path: '/reports', icon: ReportsIcon, label: 'Reports', section: 'reports' }] },
  // Messaging API: only when staff switched it on for the workspace and the
  // person may manage API keys (GET /api/tenant).
  {
    label: 'Developer',
    items: [
      { path: '/developer/api-keys', icon: KeysIcon, label: 'API Keys', permission: 'developer' },
      { path: '/developer/delivery-log', icon: DeliveryIcon, label: 'Delivery Log', permission: 'developer' },
      { path: '/developer/usage', icon: UsageIcon, label: 'Usage & Plan', permission: 'developer' },
      { path: '/developer/docs', icon: DocsIcon, label: 'API Docs', permission: 'developer' },
    ],
  },
  // For everyone in the workspace.
  { label: 'Help', items: [{ path: '/support', icon: SupportIcon, label: 'Support' }] },
];

const AppSidebar = ({ onLogout, workspace }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { isMobile, setOpenMobile } = useSidebar();
  const apiOnly = useApiOnly();
  const logo = useSyncExternalStore(subscribeTheme, getLogo);
  const effect = useActiveEffect();
  const effectsOff = useEffectsOff();
  const access = {
    view_team: canSeeTeam(workspace.permissions),
    manage_whatsapp: Boolean(workspace.permissions?.manage_whatsapp),
    developer: canSeeDeveloper(workspace),
    sections: Array.isArray(workspace.sections) ? workspace.sections : mySections(user),
  };
  const canTasks = !apiOnly && hasSection(access.sections, 'sales_tasks');
  const { counts, dots, refresh } = useNavCounts(location.pathname.startsWith('/templates') ? 'templates' : null);

  useEffect(() => {
    const socket = socketIO(api.baseUrl, { auth: { token: localStorage.getItem('leados_token') }, transports: ['websocket', 'polling'] });
    socket.on('sales_task_update', (data) => {
      if (!canTasks) return;
      refresh();
      if (data.event === 'created' && data.task && 'Notification' in window && Notification.permission === 'granted') {
        const labels = { call: 'New demo call booked', hot_lead: 'New hot lead', followup: 'New follow-up task', overdue: 'Overdue follow-up' };
        const notification = new Notification(labels[data.task.task_type] || 'New sales task', { body: 'Click to open the lead conversation.', tag: `sales-task-${data.task.id}` });
        notification.onclick = async () => {
          window.focus();
          await api.put(`/sales-tasks/lead/${data.task.lead_id}/read`, {}).catch(() => {});
          navigate('/inbox', { state: { leadId: data.task.lead_id } });
          notification.close();
        };
      }
    });
    socket.on('incoming_message', refresh);
    socket.on('nav:changed', refresh);
    return () => socket.disconnect();
  }, [navigate, canTasks, refresh]);

  const go = (path) => {
    if (path === '/sales-tasks' && 'Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {});
    }
    navigate(path);
    if (isMobile) setOpenMobile(false);
  };
  const isActive = (path) => location.pathname === path || location.pathname.startsWith(`${path}/`);

  return (
    <Sidebar collapsible="icon" className="getnera-sidebar">
      <SeasonalEffect />
      <SidebarHeader className="border-b border-sidebar-border/70 px-2 py-2.5">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" className="getnera-brand group-data-[collapsible=icon]:size-9! hover:bg-transparent active:bg-transparent">
              <SidebarLogo src={logo} fallback={getneraLogo} className="size-9 rounded-lg" />
              <div className="grid flex-1 text-left leading-tight group-data-[collapsible=icon]:hidden">
                <span className="truncate text-[15px] font-bold tracking-tight text-sidebar-accent-foreground">Getnera</span>
                <span className="truncate text-[11px] text-sidebar-muted">{user?.tenant_name || 'Your workspace'}</span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent className="no-scrollbar gap-0.5 py-2">
        {menuForWorkspace(menuSections(SECTIONS, access), apiOnly).map((section) => (
          <SidebarGroup key={section.label} className="getnera-nav-group px-2.5 py-1.5">
            <SidebarGroupLabel className="h-6 px-2 text-[11px] font-semibold tracking-wider uppercase text-sidebar-label group-data-[collapsible=icon]:hidden">{section.label}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu className="gap-0.5">
                {section.items.map((item) => {
                  const Icon = item.icon;
                  const badge = counts[item.page] || 0;
                  const dot = Boolean(dots[item.page]);
                  return (
                    <SidebarMenuItem key={item.path}>
                      <SidebarMenuButton
                        isActive={isActive(item.path)}
                        tooltip={badge || dot ? `${item.label} (${badge ? `${badge} ` : ''}${item.badgeText})` : item.label}
                        onClick={() => go(item.path)}
                        className="getnera-nav-item group-data-[collapsible=icon]:size-9! group-data-[collapsible=icon]:p-0!"
                      >
                        <span className="getnera-nav-icon">{item.whatsapp ? <FaWhatsapp className="ni-whatsapp" /> : <Icon />}</span>
                        <span className="getnera-nav-label">{item.label}</span>
                        <NavBadge count={badge} dot={dot} text={item.badgeText} />
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border/70 p-2">
        <SidebarMenu className="getnera-account-menu">
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton size="lg" isActive={isActive('/settings') || isActive('/billing')} className="getnera-account-button group-data-[collapsible=icon]:size-9! data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-teal-100 text-sm font-bold text-teal-800">
                    {user?.name ? user.name.trim()[0].toUpperCase() : 'U'}
                  </span>
                  <div className="grid flex-1 text-left leading-tight group-data-[collapsible=icon]:hidden">
                    <span className="truncate text-[13px] font-semibold">{user?.name || 'User'}</span>
                    <span className="truncate text-[11.5px] text-sidebar-subtle">{user?.email || roleLabel(user?.role)}</span>
                  </div>
                  <FiMoreVertical className="ml-auto size-4" />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="w-(--radix-dropdown-menu-trigger-width) min-w-56" side={isMobile ? 'bottom' : 'right'} align="end" sideOffset={4}>
                <div className="px-2 py-1.5 text-sm">
                  <div className="truncate font-semibold">{user?.name || 'User'}</div>
                  <div className="truncate text-xs text-muted-foreground">{user?.email || ''} · {roleLabel(user?.role)}</div>
                </div>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => go('/settings')}><FiSettings /> Settings</DropdownMenuItem>
                {/* Billing is for Owners and Admins (Admins can look, only Owners pay). */}
                {/* API only workspaces: their plan is on Developer → Usage & Plan. */}
                {user?.role !== 'staff' && !apiOnly && <DropdownMenuItem onSelect={() => go('/billing')}><FiCreditCard /> Billing</DropdownMenuItem>}
                <DropdownMenuItem onSelect={() => go('/account/sessions')}><FiMonitor /> My sessions</DropdownMenuItem>
                {effect && <DropdownMenuItem onSelect={() => setEffectsOff(!effectsOff)}><IoSparklesOutline /> {effectsOff ? 'Turn on effects' : 'Turn off effects'}</DropdownMenuItem>}
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onSelect={onLogout}><FiLogOut /> Log out</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
};

export default AppSidebar;
