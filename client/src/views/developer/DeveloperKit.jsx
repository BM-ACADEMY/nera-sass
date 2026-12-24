import { useState } from 'react';
import toast from 'react-hot-toast';
import { FiCheck, FiCopy } from 'react-icons/fi';
import { Button } from '@/components/ui/button';

export function CopyButton({ text, label = 'Copy', size = 'sm', variant = 'outline' }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setDone(true);
      toast.success('Copied');
      setTimeout(() => setDone(false), 2000);
    } catch {
      toast.error('Could not copy. Select the text and copy it yourself.');
    }
  };
  return <Button type="button" size={size} variant={variant} onClick={copy}>{done ? <FiCheck /> : <FiCopy />} {label}</Button>;
}

const count = (n) => Number(n || 0).toLocaleString('en-IN');

// Messages of a month: the total, then how it splits into OTPs and
// notifications. `used`: { total, otp, notification } of GET /api/api-keys/usage.
export function MessageSplit({ used }) {
  const otp = used.total ? (100 * used.otp) / used.total : 0;
  const parts = [
    { label: 'OTPs', value: used.otp, share: otp, rounded: Math.round(otp), color: 'bg-teal-600' },
    { label: 'Notifications', value: used.notification, share: 100 - otp, rounded: 100 - Math.round(otp), color: 'bg-indigo-500' },
  ];
  return (
    <div className="flex flex-col gap-5">
      <div className="text-4xl font-semibold tracking-tight text-slate-900 tabular-nums">{count(used.total)}</div>
      <div aria-hidden="true" className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-slate-100">
        {used.total > 0 && <div className="bar-grow flex w-full gap-0.5 bg-card">{parts.filter((part) => part.value > 0).map((part) => <div key={part.label} className={`h-full min-w-1 ${part.color}`} style={{ width: `${part.share}%` }} />)}</div>}
      </div>
      <dl className="grid grid-cols-2 gap-4">
        {parts.map((part) => (
          <div key={part.label} className="min-w-0">
            <dt className="flex items-center gap-2 text-[13px] text-slate-600"><span className={`size-2.5 shrink-0 rounded-sm ${part.color}`} />{part.label}</dt>
            <dd className="mt-1 flex flex-wrap items-baseline gap-x-2 pl-[18px] tabular-nums">
              <strong className="text-xl font-semibold text-slate-900">{count(part.value)}</strong>
              {used.total > 0 && <span className="text-[13px] text-muted-foreground">{part.value && !part.rounded ? '<1' : part.rounded}%</span>}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
