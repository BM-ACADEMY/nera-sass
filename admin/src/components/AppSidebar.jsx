import React, { useSyncExternalStore } from 'react';
import { FiLogOut, FiMoreVertical, FiSettings, FiUser, FiShield, FiMonitor, FiLock } from 'react-icons/fi';
import getneraLogo from '@/assets/getnera-logo.png';
import { FaWhatsapp } from 'react-icons/fa';
import { IoColorPaletteOutline, IoSparklesOutline } from 'react-icons/io5';
import { getLogo, getLogoLook, setEffectsOff, subscribeTheme } from '../theme/runtime';
import SidebarLogo from '../theme/SidebarLogo';
import NavBadge from '../theme/NavBadge';
import SeasonalEffect, { useActiveEffect, useEffectsOff } from '../theme/SeasonalEffect';
import UserAvatar from './UserAvatar';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from '@/components/ui/sidebar';

// Platform navigation: brand, the menu in labelled sections, and the signed-in
// admin (account settings and sign-out live in that profile menu).
// `sections`: [{ label, items: [{ key, icon, label, badge?, dot?, badgeText?, whatsapp? }] }]
const AppSidebar = ({
  sections,
  activeTab,
  onSelect,
  onOpenSettings,
  onOpenCustomization, // null: this person may not change the themes
  workspaceCount,
  userCount,
  userProfile,
  onOpenAppLock,
  onLockNow, // null: app lock is off
  onLogout,
}) => {
  const { isMobile, setOpenMobile } = useSidebar();
  const logo = useSyncExternalStore(subscribeTheme, getLogo);
  const logoLook = useSyncExternalStore(subscribeTheme, getLogoLook);
  const effect = useActiveEffect();
  const effectsOff = useEffectsOff();

  const select = (key) => {
    onSelect(key);
    if (isMobile) setOpenMobile(false);
  };
  const openSettings = (section) => {
    onOpenSettings(section);
    if (isMobile) setOpenMobile(false);
  };

  return (
    <Sidebar collapsible="icon" className="getnera-sidebar">
      <SeasonalEffect />
      <SidebarHeader className="border-b border-sidebar-border/70 px-2 py-2.5">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" className="getnera-brand h-auto min-h-12 group-data-[collapsible=icon]:size-auto! hover:bg-transparent active:bg-transparent">
              <SidebarLogo src={logo} fallback={getneraLogo} alt="Getnera" look={logoLook} className="rounded-lg" />
              <div className="grid min-w-0 flex-1 text-left leading-tight group-data-[collapsible=icon]:hidden">
                <span className="truncate text-[15px] font-bold tracking-tight text-sidebar-accent-foreground">Getnera Admin</span>
                <span className="truncate text-[11px] text-sidebar-muted">
                  {workspaceCount} workspace{workspaceCount === 1 ? '' : 's'} · {userCount} users
                </span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent className="no-scrollbar gap-0.5 py-2">
        {sections.filter((section) => section.items.length).map((section) => (
          <SidebarGroup key={section.label} className="getnera-nav-group px-2.5 py-1.5">
            <SidebarGroupLabel className="h-6 px-2 text-[11px] font-semibold tracking-wider uppercase text-sidebar-label group-data-[collapsible=icon]:hidden">
              {section.label}
            </SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu className="gap-0.5">
                {section.items.map(({ key, icon: Icon, label, badge, dot, badgeText, whatsapp }) => (
                  <SidebarMenuItem key={key}>
                    <SidebarMenuButton
                      isActive={activeTab === key}
                      tooltip={badge || dot ? `${label} (${badge ? `${badge} ` : ''}${badgeText})` : label}
                      onClick={() => select(key)}
                      className="getnera-nav-item group-data-[collapsible=icon]:size-9! group-data-[collapsible=icon]:p-0!"
                    >
                      <span className="getnera-nav-icon">
                        {whatsapp ? <FaWhatsapp className="ni-whatsapp" /> : <Icon />}
                      </span>
                      <span className="getnera-nav-label">{label}</span>
                      <NavBadge count={badge} dot={dot} text={badgeText} />
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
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
                <SidebarMenuButton size="lg" isActive={activeTab === 'settings' || activeTab === 'customization'} className="getnera-account-button group-data-[collapsible=icon]:size-9! data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground">
                  <UserAvatar name={userProfile?.name} role={userProfile?.staff_role || 'superadmin'} size={32} />
                  <div className="grid flex-1 text-left leading-tight group-data-[collapsible=icon]:hidden">
                    <span className="truncate text-[13px] font-semibold">{userProfile?.name || 'Platform Admin'}</span>
                    <span className="truncate text-[11.5px] text-sidebar-subtle">{userProfile?.email || ''}</span>
                  </div>
                  <FiMoreVertical className="ml-auto size-4" />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                className="w-(--radix-dropdown-menu-trigger-width) min-w-56"
                side={isMobile ? 'bottom' : 'right'}
                align="end"
                sideOffset={4}
              >
                <div className="px-2 py-1.5 text-sm">
                  <div className="truncate font-semibold">{userProfile?.name || 'Platform Admin'}</div>
                  <div className="truncate text-xs text-muted-foreground">{userProfile?.email || ''}</div>
                </div>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => openSettings('profile')}><FiUser /> Profile</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => openSettings('two-step')}><FiShield /> Two-step verification</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => openSettings('sessions')}><FiMonitor /> My sessions</DropdownMenuItem>
                {onOpenCustomization && (
                  <DropdownMenuItem onSelect={() => { onOpenCustomization(); if (isMobile) setOpenMobile(false); }}><IoColorPaletteOutline /> Customization</DropdownMenuItem>
                )}
                <DropdownMenuItem onSelect={() => openSettings(null)}><FiSettings /> Settings</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => { onOpenAppLock(); if (isMobile) setOpenMobile(false); }}><FiLock /> App lock</DropdownMenuItem>
                {onLockNow && <DropdownMenuItem onSelect={onLockNow}><FiLock /> Lock now</DropdownMenuItem>}
                {effect && <DropdownMenuItem onSelect={() => setEffectsOff(!effectsOff)}><IoSparklesOutline /> {effectsOff ? 'Turn on effects' : 'Turn off effects'}</DropdownMenuItem>}
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onSelect={onLogout}>
                  <FiLogOut /> Log out
                </DropdownMenuItem>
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
