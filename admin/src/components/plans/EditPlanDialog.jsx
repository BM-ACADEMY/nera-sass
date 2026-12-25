import React, { useState } from 'react';
import { toast } from 'sonner';
import { FiAlertTriangle, FiArrowRight } from 'react-icons/fi';
import axiosClient from '../../api/axiosClient';
import ConfirmDialog from '../ConfirmDialog';
import { FormField } from '../FormField';
import { Switch } from '../customization/controls';
import PasswordInput from '../security/PasswordInput';
import { errorText } from '../payments/paymentCells';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { FIELDS, SECTIONS, diff, featureWarnings, labelOf, orderWarnings, sectionOrderWarnings, sectionWarnings, rupees, showValue, toForm, withGst } from './planFields';

const Warnings = ({ items }) => (items.length > 0 && (
  <ul className="flex flex-col gap-1.5 rounded-lg bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
    {items.map((text) => <li key={text} className="flex gap-2"><FiAlertTriangle className="mt-0.5 shrink-0" /> {text}</li>)}
  </ul>
));

const Field = ({ field, value, error, gstRate, onChange }) => {
  const id = `plan-${field.key}`;
  if (field.type === 'switch') {
    return (
      <div className="flex items-center justify-between gap-4 rounded-lg border border-border px-4 py-3 sm:col-span-2">
        <div>
          <label htmlFor={id} className="text-sm font-semibold">{field.label}</label>
          <p className="text-xs text-muted-foreground">Off: nobody can buy or renew it online. Running customers keep it until their end date.</p>
        </div>
        <Switch id={id} label={field.label} checked={value} onChange={onChange} />
      </div>
    );
  }
  if (field.type === 'sections') {
    const chosen = value ?? SECTIONS.map(([key]) => key);
    return (
      <fieldset className="rounded-lg border border-border px-4 py-3 sm:col-span-2">
        <legend className="px-1 text-sm font-semibold">{field.label}</legend>
        <p className="mb-3 text-xs text-muted-foreground">{field.hint}</p>
        <div className="grid gap-2.5 sm:grid-cols-3">
          {SECTIONS.map(([key, label]) => (
            <label key={key} className="flex w-fit cursor-pointer items-center gap-2 text-[13px]">
              <input type="checkbox" className="size-4 accent-primary" checked={chosen.includes(key)} onChange={(e) => onChange(e.target.checked ? [...chosen, key] : chosen.filter((k) => k !== key))} /> {label}
            </label>
          ))}
        </div>
      </fieldset>
    );
  }
  const total = field.gst ? withGst(value, gstRate) : null;
  const hint = total ? `+ ${rupees(total.gst)} GST (${gstRate}%) = ${rupees(total.total)}` : field.hint;
  const props = { id, value, 'aria-invalid': Boolean(error), onChange: (e) => onChange(e.target.value) };
  const noLimit = field.unlimited && value === '-1';
  return (
    <FormField label={field.label} htmlFor={id} hint={hint} error={error} className={field.wide ? 'sm:col-span-2' : undefined}>
      {field.type === 'lines' ? <Textarea rows={5} {...props} />
        : field.type === 'price' ? (
          <div className="relative">
            <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground">₹</span>
            <Input inputMode="decimal" className="h-10 pl-7 tabular-nums" {...props} />
          </div>
        ) : <Input inputMode={field.type === 'count' ? 'numeric' : undefined} maxLength={field.max} className="h-10" {...props} value={noLimit ? '' : value} placeholder={noLimit ? 'No limit' : undefined} disabled={noLimit} />}
      {field.unlimited && (
        <label className="flex w-fit cursor-pointer items-center gap-2 text-[13px]">
          <input type="checkbox" className="size-4 accent-primary" checked={noLimit} onChange={(e) => onChange(e.target.checked ? '-1' : '')} /> No limit
        </label>
      )}
    </FormField>
  );
};

// Edits one plan in two steps: the form, then old → new with the password.
// Mounted only while open.
const EditPlanDialog = ({ kind, plan, plans, gstRate, onClose, onSaved, onReload }) => {
  const [form, setForm] = useState(() => toForm(kind, plan));
  const [review, setReview] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [stale, setStale] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState(null);

  const { changes, errors } = diff(kind, plan, form);
  const changed = Object.keys(changes);
  const next = { ...plan, ...changes };
  const warnings = [...(kind === 'full' ? [...sectionWarnings(next), ...('sections' in changes ? sectionOrderWarnings(plans, next) : []), ...featureWarnings(next)] : []), ...('price_inr' in changes ? orderWarnings(plans, next) : [])];

  const close = () => {
    if (saving) return;
    if (!changed.length && !Object.keys(errors).length) { onClose(); return; }
    setConfirm({ title: 'Discard your changes?', description: `Nothing on ${plan.name} has been saved yet.`, actionLabel: 'Discard', destructive: true, run: onClose });
  };

  const submit = async (event) => {
    event.preventDefault();
    if (saving) return;
    if (!review) { setReview(true); setError(''); return; }
    if (!password) { setError('Enter your password.'); return; }
    setSaving(true);
    setError('');
    try {
      await axiosClient.patch(`/admin/billing/${kind === 'api' ? `api-plans/${plan.code}` : `plans/${plan.id}`}`, { changes, updated_at: plan.updated_at, password });
      toast.success(`${next.name} saved`);
      onSaved();
    } catch (err) {
      setError(errorText(err, 'That did not work. Nothing was changed.'));
      setStale(err.response?.data?.code === 'PLAN_CHANGED');
      setPassword('');
      setSaving(false);
    }
  };

  return (
    <>
      <Dialog open onOpenChange={(open) => !open && close()}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl" onInteractOutside={(event) => event.preventDefault()}>
          <form onSubmit={submit} noValidate className="flex min-w-0 flex-col gap-5">
            <DialogHeader>
              <DialogTitle>{review ? 'Check the change' : `Edit ${plan.name}`}</DialogTitle>
              <DialogDescription>
                {review
                  ? `${plan.customers === 1 ? '1 workspace is' : `${plan.customers.toLocaleString('en-IN')} workspaces are`} on ${plan.name} now. They keep their price and what they bought until their period ends; a higher limit or a new section reaches them at once.`
                  : 'Prices are before GST. A new price is used for new payments and renewals only.'}
              </DialogDescription>
            </DialogHeader>

            {!review ? (
              <div className="grid gap-4 sm:grid-cols-2">
                {FIELDS[kind].map((field) => (
                  <Field key={field.key} field={field} value={form[field.key]} error={errors[field.key]} gstRate={gstRate} onChange={(value) => setForm((f) => ({ ...f, [field.key]: value }))} />
                ))}
              </div>
            ) : (
              <>
                <dl className="divide-y divide-border rounded-lg border border-border">
                  {changed.map((key) => (
                    <div key={key} className="grid gap-1 px-4 py-3 text-sm sm:grid-cols-[10rem_1fr] sm:gap-4">
                      <dt className="text-muted-foreground">{labelOf(kind, key)}</dt>
                      <dd className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 break-words">
                        <span className="text-muted-foreground line-through">{showValue(kind, key, plan[key])}</span>
                        <FiArrowRight className="shrink-0" aria-label="changes to" />
                        <strong className="font-semibold">{showValue(kind, key, changes[key])}</strong>
                      </dd>
                    </div>
                  ))}
                </dl>
                <FormField label="Your login password" htmlFor="plan-password" error={error && <span role="alert">{error}</span>}>
                  <PasswordInput id="plan-password" autoFocus autoComplete="current-password" value={password} disabled={saving || stale} aria-invalid={Boolean(error)} onChange={(e) => { setPassword(e.target.value); setError(''); }} />
                </FormField>
              </>
            )}
            <Warnings items={warnings} />

            <DialogFooter>
              {review
                ? <Button type="button" variant="outline" disabled={saving} onClick={() => { setReview(false); setPassword(''); setError(''); }}>Back</Button>
                : <Button type="button" variant="outline" onClick={close}>Cancel</Button>}
              {stale
                ? <Button type="button" onClick={onReload}>Load the new values</Button>
                : <Button type="submit" disabled={saving || !changed.length || Object.keys(errors).length > 0}>{saving && <Spinner />} {review ? 'Save changes' : 'Review changes'}</Button>}
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <ConfirmDialog confirm={confirm} onClose={() => setConfirm(null)} />
    </>
  );
};

export default EditPlanDialog;
