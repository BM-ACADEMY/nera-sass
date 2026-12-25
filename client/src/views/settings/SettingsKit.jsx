import { FiUser, FiBriefcase, FiShield, FiLock, FiActivity, FiLink, FiDatabase } from 'react-icons/fi';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { findSection } from './settingsPolicy.js';

// Building blocks of the Settings pages: section icons, title, label + field rows.

const SECTION_ICONS = { profile: FiUser, brand: FiBriefcase, 'two-step': FiShield, password: FiLock, activity: FiActivity, data: FiDatabase, integrations: FiLink };

export const SectionIcon = ({ section, className }) => {
  const Icon = SECTION_ICONS[section];
  return <Icon aria-hidden="true" className={cn('size-[18px] shrink-0', className)} />;
};

// Title of one settings page; the list of sections is beside it (SettingsView.jsx).
export const SettingsPageHeader = ({ section }) => {
  const meta = findSection(section);
  return (
    <div className="mb-5">
      <h2 className="text-lg font-bold tracking-tight text-slate-900">{meta.title}</h2>
      <p className="mt-0.5! text-sm text-muted-foreground">{meta.text}</p>
    </div>
  );
};

export const FormRow = ({ label, htmlFor, hint, children }) => (
  <div className="flex flex-col gap-1.5">
    <Label htmlFor={htmlFor} className="text-[13px] font-semibold text-slate-700">{label}</Label>
    {children}
    {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
  </div>
);

// Label/value rows that cannot be edited; a lock shows they are fixed.
export const InfoList = ({ rows }) => (
  <dl className="divide-y divide-border">
    {rows.map((row) => (
      <div key={row.key || row.label} className="flex items-center justify-between gap-4 py-2.5">
        <dt className="text-sm text-muted-foreground">{row.label}</dt>
        <dd className={cn('flex min-w-0 items-center gap-1.5 text-right text-sm font-medium', row.mono && 'font-mono text-[12.5px]')}>
          <span className="truncate">{row.value || '—'}</span>
          {row.locked && <FiLock className="size-3.5 shrink-0 text-muted-foreground" aria-label="Read only" />}
        </dd>
      </div>
    ))}
  </dl>
);

export const Callout = ({ tone = 'muted', children, className }) => {
  const tones = {
    muted: 'border-slate-200 bg-slate-50 text-slate-700',
    info: 'border-blue-200 bg-blue-50 text-blue-800',
    ok: 'border-green-200 bg-green-50 text-green-800',
    warn: 'border-amber-200 bg-amber-50 text-amber-800',
    error: 'border-red-200 bg-red-50 text-red-800',
  };
  return <div className={cn('rounded-lg border px-3.5 py-2.5 text-[13px]', tones[tone], className)}>{children}</div>;
};
