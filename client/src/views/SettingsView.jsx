import { useState, useEffect, useCallback } from 'react';
import { Link, useParams, Navigate } from 'react-router-dom';
import { FiArrowLeft, FiChevronRight } from 'react-icons/fi';
import { api } from '../services/api.js';
import { settingsSections, settingsLoadState, findSection, roleLabel } from './settings/settingsPolicy.js';
import { syncCurrentUser } from '../hooks/useAuth.js';
import { NOTICE_KEY, NOTICES, USER_KEY } from '../services/session.js';
import { HeaderSkeleton, LoadError, Page, PageHeader } from '../components/layout/PageKit.jsx';
import { SectionIcon, Callout } from './settings/SettingsKit.jsx';
import { ProfileSection } from './settings/ProfileSection.jsx';
import { BrandProfileSection } from './settings/BrandProfileSection.jsx';
import { TwoStepSection } from './settings/TwoStepSection.jsx';
import { PasswordSection } from './settings/PasswordSection.jsx';
import { ActivitySection } from './settings/ActivitySection.jsx';
import { DataSection } from './settings/DataSection.jsx';
import { IntegrationsSection } from './settings/IntegrationsSection.jsx';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

// Customer Settings, a list of sections with the open one beside it
// (/settings/<section>); on a phone the list comes first. Everything is read from the
// signed-in user's own workspace (the server decides which one from the
// session); what can be edited follows the permission flags in GET
// /api/tenant, and the server checks every change again.
// Billing is its own page (/billing), so is Team (/team); WhatsApp is on the
// WhatsApp Number page.
export const SettingsView = () => {
  const { section } = useParams();
  const [tenantInfo, setTenantInfo] = useState(null);
  const [brand, setBrand] = useState(null);
  const [me, setMe] = useState(null);
  const [loaded, setLoaded] = useState(false); // at least one complete load
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0); // remounts the forms after each load
  const [reloadKey, setReloadKey] = useState(0);
  const load = useCallback(() => setReloadKey((key) => key + 1), []);

  useEffect(() => {
    let active = true;
    Promise.all([api.getTenant(), api.getClients(), api.getMe()])
      .then(([tenant, clients, profile]) => {
        if (!active) return;
        setTenantInfo(tenant);
        setBrand(clients.clients?.[0] || null);
        setMe(profile);
        setError('');
        setLoaded(true);
        setVersion((v) => v + 1);
        syncCurrentUser(profile); // header and sidebar show the current name and role
      })
      .catch((err) => {
        if (active) setError(err.message || 'Please check your connection and try again.');
      });
    return () => { active = false; };
  }, [reloadKey]);

  // Every session was revoked by the server, including this one.
  const signedOutEverywhere = () => {
    localStorage.removeItem(USER_KEY);
    sessionStorage.setItem(NOTICE_KEY, NOTICES.signedOutEverywhere);
    window.location.href = '/login';
  };

  if (section && !findSection(section)) return <Navigate to="/settings" replace />;

  const view = settingsLoadState({ loaded, error });
  if (view === 'loading') {
    return (
      <Page>
        <HeaderSkeleton />
        <div role="status" aria-label="Loading" className="grid gap-5 lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-8">
          <Skeleton className="h-80 rounded-2xl" />
          <div className="hidden flex-col gap-5 lg:flex"><Skeleton className="h-72 rounded-2xl" /><Skeleton className="h-48 rounded-2xl" /></div>
        </div>
      </Page>
    );
  }
  // Nothing loaded: show the problem and a retry, never empty forms.
  if (view === 'error') return <LoadError title="Settings could not be loaded" error={error} onRetry={load} />;

  const props = { tenantInfo, brand, me, onSaved: load };
  const tenant = tenantInfo?.tenant || {};
  const sections = settingsSections(tenantInfo?.permissions, tenant.workspace_type === 'api_only');
  // A section this person may not open (for example Activity for an agent).
  if (section && !sections.some((s) => s.key === section)) return <Navigate to="/settings" replace />;
  // /settings is the list on a phone; a wide screen opens the first section beside it.
  const open = section || 'profile';

  return (
    <Page>
      <PageHeader title="Settings" text="Your account and how this workspace works." />
      {view === 'ready-with-error' && <Callout tone="error">Could not refresh settings ({error}). Showing the last loaded values.</Callout>}

      <div className="grid items-start gap-5 lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-8">
        <aside className={cn('overflow-hidden rounded-2xl border border-border bg-card shadow-xs lg:sticky lg:top-6 lg:block', section && 'hidden')}>
          <div className="flex items-center gap-3 border-b border-border p-4">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#064b4d] font-semibold text-white">{me?.name ? me.name.trim()[0].toUpperCase() : 'U'}</span>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-slate-900">{me?.name || 'Your account'}</div>
              <div className="truncate text-xs text-muted-foreground">{[roleLabel(me?.role), tenant.name].filter(Boolean).join(', ')}</div>
            </div>
          </div>
          <nav aria-label="Settings" className="flex flex-col p-2">
            {sections.map((s) => (
              <Link key={s.key} to={`/settings/${s.key}`} aria-current={s.key === section ? 'page' : undefined}
                className={cn('group flex items-center gap-3 rounded-lg px-3 py-3 text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring lg:py-2.5',
                  s.key === open ? 'text-slate-700 lg:bg-[color:var(--brand-50,var(--color-teal-50))] lg:font-semibold lg:text-[color:var(--brand-text,var(--color-teal-900))]' : 'text-slate-700 hover:bg-muted')}>
                <SectionIcon section={s.key} className="text-slate-500 lg:group-aria-[current=page]:text-[color:var(--brand-text,var(--color-teal-800))]" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{s.title}</span>
                  <span className="block truncate text-xs font-normal text-muted-foreground lg:hidden">{s.text}</span>
                </span>
                {s.key === 'two-step' && <Badge variant={me?.mfa_enabled ? 'success' : 'danger'}>{me?.mfa_enabled ? 'On' : 'Off'}</Badge>}
                <FiChevronRight className="shrink-0 text-slate-400 lg:hidden" />
              </Link>
            ))}
          </nav>
        </aside>

        <div key={open} className={cn('page-enter min-w-0', !section && 'hidden lg:block')}>
          <Link to="/settings" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-[color:var(--brand-text,var(--color-teal-800))] lg:hidden"><FiArrowLeft /> All settings</Link>
          {open === 'profile' && <ProfileSection key={version} {...props} />}
          {open === 'brand' && <BrandProfileSection key={version} {...props} />}
          {open === 'two-step' && <TwoStepSection key={version} {...props} />}
          {open === 'password' && <PasswordSection key={version} {...props} onSignedOutEverywhere={signedOutEverywhere} />}
          {open === 'activity' && <ActivitySection {...props} />}
          {open === 'data' && <DataSection />}
          {open === 'integrations' && <IntegrationsSection key={version} />}
        </div>
      </div>
    </Page>
  );
};
