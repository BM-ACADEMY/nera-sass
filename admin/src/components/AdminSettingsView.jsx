import React, { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { FiArrowLeft, FiChevronRight } from 'react-icons/fi';
import axiosClient from '../api/axiosClient';
import UserAvatar from './UserAvatar';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import ProfileSettings from './settings/ProfileSettings';
import TwoStepSettings from './settings/TwoStepSettings';
import PasswordSettings from './settings/PasswordSettings';
import SystemSettings from './settings/SystemSettings';
import SessionsSettings from './settings/SessionsSettings';
import { SETTINGS_SECTIONS } from './settings/SettingsPageHeader';
import { PageHeader } from './layout/PageKit';

const BASE = '/dashboard/settings';
const ROLE_NAMES = { founder: 'Admin (Owner)', ops: 'Staff' };

const AdminSettingsView = ({ userProfile, section, permissions = {}, onProfileChanged }) => {
  const [account, setAccount] = useState(null);
  const canSystem = Boolean(permissions['platform.staff.manage']);

  const loadAccount = async () => {
    try {
      setAccount((await axiosClient.get('/auth/me')).data);
    } catch {
      setAccount(null);
    }
  };
  useEffect(() => { loadAccount(); }, [section]);

  if (section && !SETTINGS_SECTIONS[section] && !(section === 'system' && (canSystem || !userProfile))) return <Navigate to={BASE} replace />;
  // /settings is the list on a phone; a wide screen opens the profile beside it.
  const open = section || 'profile';
  const methods = account?.mfa_methods || userProfile?.mfa_methods || [];

  return (
    <>
      <PageHeader title="Settings" text="Your admin account and how you sign in." />
      <div className="grid items-start gap-5 lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-8">
        <aside className={cn('overflow-hidden rounded-2xl border border-border bg-card shadow-xs lg:sticky lg:top-22 lg:block', section && 'hidden')}>
          <div className="flex items-center gap-3 border-b border-border p-4">
            <UserAvatar name={userProfile?.name} role={userProfile?.staff_role} size={40} />
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-slate-900">{userProfile?.name || 'Admin'}</div>
              <div className="truncate text-xs text-muted-foreground">{ROLE_NAMES[userProfile?.staff_role] || 'Staff'}</div>
            </div>
          </div>
          <nav aria-label="Settings" className="flex flex-col p-2">
            {Object.entries(SETTINGS_SECTIONS).map(([slug, { icon: Icon, title, text }]) => (
              <Link key={slug} to={`${BASE}/${slug}`} aria-current={slug === section ? 'page' : undefined}
                className={cn('flex items-center gap-3 rounded-lg px-3 py-3 text-sm text-slate-700 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring lg:py-2.5',
                  slug === open ? 'lg:bg-[color:var(--brand-50,var(--color-teal-50))] lg:font-semibold lg:text-[color:var(--brand-text,var(--color-teal-900))]' : 'hover:bg-muted')}>
                <Icon aria-hidden="true" className={cn('size-[18px] shrink-0 text-slate-500', slug === open && 'lg:text-[color:var(--brand-text,var(--color-teal-800))]')} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{title}</span>
                  <span className="block truncate text-xs font-normal text-muted-foreground lg:hidden">{text}</span>
                </span>
                {slug === 'two-step' && (account || userProfile) && <Badge variant={methods.length ? 'success' : 'danger'}>{methods.length ? 'On' : 'Off'}</Badge>}
                <FiChevronRight className="shrink-0 text-slate-400 lg:hidden" />
              </Link>
            ))}
          </nav>
        </aside>

        <div key={open} className={cn('page-enter min-w-0', !section && 'hidden lg:block')}>
          <Link to={BASE} className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-[color:var(--brand-text,var(--color-teal-800))] lg:hidden"><FiArrowLeft /> All settings</Link>
          {open === 'profile' && <ProfileSettings account={account} userProfile={userProfile} onSaved={() => { loadAccount(); onProfileChanged?.(); }} />}
          {open === 'two-step' && <TwoStepSettings account={account} onChanged={loadAccount} />}
          {open === 'password' && <PasswordSettings />}
          {open === 'sessions' && <SessionsSettings />}
          {open === 'system' && canSystem && <SystemSettings />}
        </div>
      </div>
    </>
  );
};

export default AdminSettingsView;
