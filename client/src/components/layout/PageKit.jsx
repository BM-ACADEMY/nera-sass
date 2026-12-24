import { FiAlertTriangle, FiRefreshCw } from 'react-icons/fi';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

// The frame every customer panel page shares: same width, same spacing, a
// plain title with its actions on the right, and matching loading, empty and
// error states.

export const Page = ({ className, children }) => (
  <div className={cn('@container mx-auto flex w-full max-w-[86rem] flex-col gap-5 p-4 sm:p-6 xl:p-8', className)}>{children}</div>
);

// On a phone the actions go below the title and share the row.
export const PageHeader = ({ title, text, badge, children }) => (
  <div className="flex flex-wrap items-center justify-between gap-4">
    <div className="min-w-0 flex-1 basis-full sm:basis-72">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <h2 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">{title}</h2>
        {badge}
      </div>
      {text && <p className="mt-1! max-w-2xl text-sm text-muted-foreground">{text}</p>}
    </div>
    {children && <div className="flex flex-wrap items-center gap-2 max-sm:w-full max-sm:[&>[data-slot=button]]:flex-1">{children}</div>}
  </div>
);

export const Panel = ({ title, text, action, className, children, ...props }) => (
  <section className={cn('flex min-w-0 flex-col rounded-2xl border border-border bg-card shadow-xs', className)} {...props}>
    {title && (
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 pt-5 sm:px-6">
        <div className="min-w-0">
          <h3 className="font-semibold text-slate-900">{title}</h3>
          {text && <p className="mt-0.5! text-[13px] text-muted-foreground">{text}</p>}
        </div>
        {action}
      </div>
    )}
    {children}
  </section>
);

export const ErrorCard = ({ title, error, onRetry, className }) => (
  <Card role="alert" className={cn('items-center gap-3 rounded-2xl px-6 py-12 text-center shadow-xs', className)}>
    <FiAlertTriangle className="size-7 text-amber-500" />
    <div className="font-semibold">{title}</div>
    {error && <p className="max-w-md text-sm text-muted-foreground">{error}</p>}
    <Button variant="outline" onClick={onRetry}><FiRefreshCw /> Try again</Button>
  </Card>
);

export const LoadError = (props) => <Page><ErrorCard {...props} /></Page>;

export const Empty = ({ icon: Icon, title, text, children, className }) => (
  <div className={cn('flex flex-col items-center gap-2 px-6 py-12 text-center', className)}>
    {Icon && <Icon className="mb-1 size-7 text-slate-400" />}
    <div className="text-sm font-semibold text-slate-900">{title}</div>
    {text && <p className="max-w-sm text-[13px] text-muted-foreground">{text}</p>}
    {children && <div className="mt-2 flex flex-wrap justify-center gap-2">{children}</div>}
  </div>
);

// ── Loading placeholders, shaped like what they stand for ──
export const HeaderSkeleton = () => (
  <div className="flex flex-col gap-2"><Skeleton className="h-7 w-44" /><Skeleton className="h-4 w-72 max-w-full" /></div>
);

export const TableSkeleton = ({ rows = 5 }) => (
  <div role="status" aria-label="Loading" className="divide-y divide-border">
    {Array.from({ length: rows }, (_, i) => (
      <div key={i} className="flex items-center gap-4 px-5 py-4 sm:px-6">
        <div className="flex flex-1 flex-col gap-2"><Skeleton className="h-3.5 w-2/5" /><Skeleton className="h-3 w-3/5" /></div>
        <Skeleton className="hidden h-3.5 w-24 sm:block" />
        <Skeleton className="h-6 w-16 rounded-full" />
      </div>
    ))}
  </div>
);

export const CardsSkeleton = ({ count = 4, className = 'grid-cols-2 lg:grid-cols-4', height = 'h-28' }) => (
  <div role="status" aria-label="Loading" className={cn('grid gap-4', className)}>
    {Array.from({ length: count }, (_, i) => <Skeleton key={i} className={cn('rounded-2xl', height)} />)}
  </div>
);

export const PageSkeleton = () => (
  <Page><HeaderSkeleton /><CardsSkeleton /><Skeleton className="h-72 rounded-2xl" /></Page>
);

// The whole app before the workspace is known: the sidebar, the top bar, a page.
export const AppSkeleton = () => (
  <div role="status" aria-label="Loading workspace" className="flex h-svh overflow-hidden bg-background">
    <div className="hidden w-64 shrink-0 flex-col gap-3 bg-sidebar p-4 md:flex">
      <div className="app-pulse mb-4 h-9 w-36 rounded-lg bg-white/15" />
      {Array.from({ length: 8 }, (_, i) => <div key={i} className="app-pulse h-8 rounded-lg bg-white/10" />)}
    </div>
    <div className="min-w-0 flex-1">
      <div className="flex h-16 items-center justify-between border-b border-border bg-card px-4 md:px-6"><Skeleton className="h-5 w-40" /><Skeleton className="h-9 w-24 rounded-lg md:w-56" /></div>
      <PageSkeleton />
    </div>
  </div>
);

// A row of choices with a highlight that slides to the chosen one.
// `options`: [[value, label], …]; all the same width.
export const Segmented = ({ value, onChange, options, label, className }) => {
  const index = options.findIndex(([key]) => key === value);
  return (
    <div role="group" aria-label={label} style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
      className={cn('relative isolate grid h-9 rounded-lg border border-border bg-muted p-0.5', className)}>
      {index >= 0 && (
        <span aria-hidden="true" style={{ width: `calc((100% - 4px) / ${options.length})`, translate: `${index * 100}% 0` }}
          className="absolute inset-y-0.5 left-0.5 -z-10 rounded-md bg-card shadow-sm motion-safe:transition-[translate] motion-safe:duration-300" />
      )}
      {options.map(([key, text]) => (
        <button key={key} type="button" aria-pressed={key === value} onClick={() => onChange(key)}
          className={cn('cursor-pointer rounded-md px-3 text-[13px] font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring', key === value ? 'text-slate-900' : 'text-muted-foreground hover:text-slate-900')}>
          {text}
        </button>
      ))}
    </div>
  );
};
