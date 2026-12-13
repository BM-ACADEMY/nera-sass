import { useState } from 'react';
import toast from 'react-hot-toast';
import { FiAlertTriangle, FiCheck, FiCopy, FiRefreshCw } from 'react-icons/fi';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

// Shared bits of the Developer pages, in the Billing page's look.

export const PageHeader = ({ icon: Icon, title, text, children }) => (
  <div className="flex flex-wrap items-center gap-3.5">
    <span className="flex size-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600 ring-4 ring-blue-100"><Icon size={20} /></span>
    <div className="min-w-0 flex-1">
      <h1 className="text-lg font-extrabold tracking-tight">{title}</h1>
      <p className="text-[13px] text-muted-foreground">{text}</p>
    </div>
    {children}
  </div>
);

export const LoadError = ({ title, error, onRetry }) => (
  <div className="p-4 md:p-8">
    <Card className="max-w-xl items-center gap-3 px-6 py-12 text-center">
      <FiAlertTriangle className="size-7 text-amber-500" />
      <div className="font-semibold">{title}</div>
      <p className="text-sm text-muted-foreground">{error}</p>
      <Button variant="outline" onClick={onRetry}><FiRefreshCw /> Try again</Button>
    </Card>
  </div>
);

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
