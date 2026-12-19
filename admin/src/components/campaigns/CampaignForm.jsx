import React, { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { FiAlertTriangle, FiCheckCircle, FiClock, FiDownload, FiFileText, FiSend, FiUploadCloud } from 'react-icons/fi';
import axiosClient from '../../api/axiosClient';
import { PageHeader } from '../layout/PageKit';
import TemplatePreview from '../templates/TemplatePreview';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { cn } from '@/lib/utils';
import { SOURCE_LABELS, defaultValues, errorText, formatNumber, isMarketing, previewShape, slotsOf, templateKey, toLocalInput, valueOf, withValue } from './helpers';

const MULTIPART = { headers: { 'Content-Type': 'multipart/form-data' } };
const HEADER_ACCEPT = { IMAGE: 'image/jpeg,image/png', VIDEO: 'video/mp4,video/3gpp', DOCUMENT: undefined };

const Field = ({ label, htmlFor, hint, action, children }) => (
  <div className="flex flex-col gap-1.5">
    <div className="flex items-center justify-between gap-2">
      <Label htmlFor={htmlFor} className="text-[12.5px] font-semibold">{label}</Label>
      {action}
    </div>
    {children}
    {hint && <p className="text-xs leading-relaxed text-muted-foreground">{hint}</p>}
  </div>
);

const Alert = ({ tone = 'red', children }) => (
  <p role={tone === 'red' ? 'alert' : undefined} className={cn('rounded-lg border px-3 py-2 text-[13px]', tone === 'red' ? 'border-red-200 bg-red-50 text-red-700' : 'border-amber-200 bg-amber-50 text-amber-700')}>{children}</p>
);

const ListResult = ({ check }) => {
  const s = check.summary;
  if (!s) return <Alert>{check.error}</Alert>;
  return (
    <div className={cn('rounded-lg border px-3 py-2.5 text-[13px]', s.ready ? 'border-green-200 bg-green-50' : 'border-red-200 bg-red-50')}>
      <div className={cn('flex items-center gap-1.5 font-semibold', s.ready ? 'text-green-700' : 'text-red-700')}>
        {s.ready ? <FiCheckCircle /> : <FiAlertTriangle />}
        {formatNumber(s.ready)} ready{s.skipped_count ? `, ${formatNumber(s.skipped_count)} rows skipped` : ''}
      </div>
      {s.skipped_count > 0 && (
        <ul className="mt-1.5 max-h-28 list-disc overflow-y-auto pl-5 text-xs">
          {s.skipped.map((row) => <li key={row.row}>Row {row.row}: {row.reason}</li>)}
          {s.skipped_count > s.skipped.length && <li>…and {formatNumber(s.skipped_count - s.skipped.length)} more</li>}
        </ul>
      )}
      {s.added_country_code > 0 && <p className="mt-1 text-xs text-muted-foreground">Added +91 to {formatNumber(s.added_country_code)} numbers without a country code.</p>}
      {s.ready > 0 && (
        <p className="mt-1 text-xs text-muted-foreground">
          {s.has_opt_in_column ? `${formatNumber(s.opted_in)} marked as agreed to receive offers.` : 'No whatsapp_opt_in column: a marketing template reaches only people who already agreed.'}
        </p>
      )}
    </div>
  );
};

const LimitBox = ({ limit }) => {
  if (!limit.connected) return <Alert tone="amber">Pick the admin WhatsApp number in WhatsApp Numbers to send campaigns.</Alert>;
  const used = limit.daily_limit ? Math.min(100, (limit.used_today / limit.daily_limit) * 100) : 0;
  return (
    <div className="rounded-lg border border-border bg-muted/40 p-3">
      <div className="text-[13px]">Today: <strong>{formatNumber(limit.used_today)}</strong> of <strong>{formatNumber(limit.daily_limit)}</strong> messages used</div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200">
        <div className={cn('h-full rounded-full', used >= 90 ? 'bg-red-500' : used >= 70 ? 'bg-amber-500' : 'bg-green-500')} style={{ width: `${used}%` }} />
      </div>
      <p className="mt-1.5 text-xs text-muted-foreground">{limit.display_phone_number || 'Admin number'} · resets daily at 5:30 AM IST</p>
      {limit.marketing_paused && <p className="mt-1 text-xs text-red-600">Meta rates this number low, so marketing templates cannot be sent.</p>}
    </div>
  );
};

/** New campaign: who, which template, when; then a review before sending. */
const CampaignForm = ({ onCancel, onCreated }) => {
  const [setup, setSetup] = useState(null);
  const [setupError, setSetupError] = useState('');
  const [name, setName] = useState('');
  const [audience, setAudience] = useState('');
  const [label, setLabel] = useState('');
  const [file, setFile] = useState(null);
  const [listCheck, setListCheck] = useState(null); // { summary } | { error, summary? }
  const [checking, setChecking] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [templateId, setTemplateId] = useState('');
  const [values, setValues] = useState({ header: null, body: {}, buttons: {} });
  const [media, setMedia] = useState(null); // { id, name }
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [sendType, setSendType] = useState('now');
  const [scheduledAt, setScheduledAt] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [review, setReview] = useState(null); // { preview, payload }
  const [sendRestLater, setSendRestLater] = useState(false);
  const fileInput = useRef(null);
  const savedList = useRef(null); // { key, id }: reviewing twice stores the list once

  useEffect(() => {
    axiosClient.get('/admin/campaigns/setup').then(({ data }) => {
      setSetup(data);
      setAudience(data.audience.total ? 'all' : 'list');
    }).catch((err) => setSetupError(errorText(err, 'Could not load templates and contacts.')));
  }, []);

  const template = setup?.templates.find((t) => templateKey(t) === templateId);
  const slots = slotsOf(template);
  const isList = audience === 'list';
  const mediaHeader = template?.fields.header && template.fields.header.format !== 'TEXT' ? template.fields.header.format : null;
  const usesList = slots.some((slot) => valueOf(values, slot).source === 'list');
  // The sheet columns the list must have; typing a text does not re-check it.
  const listColumns = slots.filter((slot) => valueOf(values, slot).source === 'list').map((slot) => slot.column).join(',');

  const listForm = (save) => {
    const form = new FormData();
    form.append('template_name', template?.name || '');
    form.append('template_language', template?.language || '');
    form.append('values', JSON.stringify(values));
    form.append('save', String(save));
    form.append('file', file);
    return form;
  };

  useEffect(() => {
    if (!file || !isList) return undefined;
    let stale = false;
    setChecking(true);
    setListCheck(null);
    axiosClient.post('/admin/campaigns/lists', listForm(false), MULTIPART)
      .then(({ data }) => { if (!stale) setListCheck({ summary: data.summary }); })
      .catch((err) => { if (!stale) setListCheck({ error: errorText(err, 'Could not read this list.'), summary: err.response?.data?.details?.summary }); })
      .finally(() => { if (!stale) setChecking(false); });
    return () => { stale = true; };
  }, [file, isList, templateId, listColumns]); // eslint-disable-line react-hooks/exhaustive-deps

  const pickTemplate = (key) => {
    setTemplateId(key);
    setValues(defaultValues(setup.templates.find((t) => templateKey(t) === key)));
    setMedia(null);
  };

  const downloadSample = async () => {
    try {
      const { data } = await axiosClient.get('/admin/campaigns/sample', {
        params: { template_name: template?.name, template_language: template?.language, values: JSON.stringify(values) }, responseType: 'blob',
      });
      const url = URL.createObjectURL(data);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'campaign_contacts_sample.xlsx';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      toast.error('Could not download the sample file');
    }
  };

  const uploadMedia = async (picked) => {
    if (!picked) return;
    setUploadingMedia(true);
    try {
      const form = new FormData();
      form.append('format', mediaHeader);
      form.append('file', picked);
      const { data } = await axiosClient.post('/admin/inbox/template-media', form, MULTIPART);
      setMedia({ id: data.media_id, name: picked.name });
    } catch (err) {
      toast.error(errorText(err, 'Could not upload the file'));
    } finally {
      setUploadingMedia(false);
    }
  };

  const problem = () => {
    if (!name.trim()) return 'Give the campaign a name.';
    if (audience === 'label' && !label) return 'Choose a label.';
    if (isList && !file) return 'Upload your contact list.';
    if (isList && !listCheck?.summary?.ready) return listCheck?.error || 'Your list has no contacts that can be used.';
    if (!template) return 'Choose a template.';
    if (mediaHeader && !media) return `Add the header ${mediaHeader.toLowerCase()}.`;
    for (const slot of slots) {
      const { source, value } = valueOf(values, slot);
      if (source === 'custom' && !value?.trim()) return `Fill in ${slot.label}.`;
      if (source === 'list' && !isList) return `${slot.label} comes from an uploaded list. Upload a list or choose another value.`;
    }
    if (sendType === 'later' && (!scheduledAt || scheduledAt <= toLocalInput())) return 'Pick a time in the future.';
    return '';
  };

  const openReview = async (e) => {
    e.preventDefault();
    const found = problem();
    setError(found);
    if (found) return;
    setBusy(true);
    try {
      let listId = null;
      if (isList) {
        const key = [file.name, file.size, file.lastModified, templateId, listColumns].join(':');
        if (savedList.current?.key !== key) {
          const { data } = await axiosClient.post('/admin/campaigns/lists', listForm(true), MULTIPART);
          savedList.current = { key, id: data.list_id };
        }
        listId = savedList.current.id;
      }
      const payload = {
        name: name.trim(),
        audience: { kind: audience, label, list_id: listId },
        template_name: template.name,
        template_language: template.language,
        values,
        header_media_id: media?.id || null,
        // A wall-clock time: the server reads it as India time.
        scheduled_at: sendType === 'later' ? scheduledAt : null,
      };
      const { data } = await axiosClient.post('/admin/campaigns/preview', payload);
      setSendRestLater(false);
      setReview({ preview: data.preview, payload });
    } catch (err) {
      setError(errorText(err, 'Could not prepare the campaign.'));
    } finally {
      setBusy(false);
    }
  };

  const confirmSend = async () => {
    setBusy(true);
    try {
      const { data } = await axiosClient.post('/admin/campaigns', { ...review.payload, preview_confirmed: true, send_rest_later: sendRestLater });
      onCreated(data.campaign);
    } catch (err) {
      toast.error(errorText(err, 'Could not start the campaign'));
      setBusy(false);
    }
  };

  if (setupError) return <Alert>{setupError}</Alert>;
  if (!setup) return <Skeleton className="h-96 rounded-xl" />;

  const p = review?.preview;
  const skipped = p ? p.audience.total - p.audience.will_send : 0;

  return (
    <form onSubmit={openReview} noValidate className="flex flex-col gap-5">
      <PageHeader title="New campaign" text="Nothing is sent until you review and confirm." />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Card className="gap-4 p-5">
          <div className="font-bold">Who receives it</div>
          <Field label="Campaign name" htmlFor="campaign-name">
            <Input id="campaign-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="e.g. New feature announcement" />
          </Field>
          <Field
            label="Audience"
            hint={!isList && isMarketing(template) ? `Marketing templates go only to people who agreed to offers: ${formatNumber(setup.audience.opted_in)} of your chat contacts.` : undefined}
          >
            <Select value={audience} onValueChange={setAudience}>
              <SelectTrigger aria-label="Audience"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all" disabled={!setup.audience.total}>All WhatsApp Chat contacts ({formatNumber(setup.audience.total)})</SelectItem>
                <SelectItem value="label" disabled={!setup.audience.labels.length}>Chat contacts with a label</SelectItem>
                <SelectItem value="list">Upload a list (CSV or Excel)</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          {audience === 'label' && (
            <Field label="Label">
              <Select value={label} onValueChange={setLabel}>
                <SelectTrigger aria-label="Label"><SelectValue placeholder="Choose a label" /></SelectTrigger>
                <SelectContent>
                  {setup.audience.labels.map((l) => <SelectItem key={l.name} value={l.name}>{l.name} ({formatNumber(l.count)})</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
          )}
          {isList && (
            <Field
              label="Contact list"
              action={<Button type="button" variant="link" size="sm" className="h-auto p-0" onClick={downloadSample}><FiDownload /> Sample file</Button>}
              hint={`Columns: phone (with country code), name, whatsapp_opt_in (yes for people who agreed to offers)${usesList ? `, ${listColumns.split(',').join(', ')}` : ''}. Up to 10,000 rows.`}
            >
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => { e.preventDefault(); setDragOver(false); if (e.dataTransfer.files[0]) setFile(e.dataTransfer.files[0]); }}
                className={cn('flex cursor-pointer flex-col items-center gap-1 rounded-lg border border-dashed px-4 py-6 text-center transition-colors hover:bg-muted/50', dragOver ? 'border-primary bg-muted/50' : 'border-border')}
              >
                {file ? <FiFileText className="size-6 text-green-600" /> : <FiUploadCloud className="size-6 text-muted-foreground" />}
                <span className="max-w-full truncate text-sm font-semibold">{file ? file.name : 'Drag your file here, or click to choose'}</span>
                <span className="text-xs text-muted-foreground">{file ? 'Click to choose another file' : '.csv or .xlsx, up to 5 MB'}</span>
              </button>
              <input ref={fileInput} type="file" accept=".csv,.xlsx,.xls" className="hidden" onChange={(e) => { if (e.target.files[0]) setFile(e.target.files[0]); e.target.value = ''; }} />
              {checking && <p className="flex items-center gap-2 text-xs text-muted-foreground"><Spinner /> Checking every row…</p>}
              {listCheck && <ListResult check={listCheck} />}
            </Field>
          )}
          <Field label="When to send" hint={sendType === 'later' ? 'India time (IST). You can edit or cancel it until it starts.' : undefined}>
            <div className="inline-flex w-fit rounded-lg border border-border bg-muted/40 p-1">
              {[['now', 'Send now', FiSend], ['later', 'Schedule', FiClock]].map(([key, text, Icon]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={sendType === key}
                  onClick={() => { setSendType(key); if (key === 'later' && !scheduledAt) setScheduledAt(toLocalInput(Date.now() + 3600000)); }}
                  className={cn('flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] font-semibold', sendType === key ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}
                >
                  <Icon /> {text}
                </button>
              ))}
            </div>
            {sendType === 'later' && <Input type="datetime-local" aria-label="Send date and time" value={scheduledAt} min={toLocalInput()} onChange={(e) => setScheduledAt(e.target.value)} className="max-w-64" />}
          </Field>
          <LimitBox limit={setup.limit} />
        </Card>

        <Card className="gap-4 p-5">
          <div className="font-bold">Message</div>
          <Field label="Approved template" hint={setup.templates.length ? undefined : 'No approved templates yet. Create one in Templates.'}>
            <Select value={templateId} onValueChange={pickTemplate} disabled={!setup.templates.length}>
              <SelectTrigger aria-label="Approved template"><SelectValue placeholder="Choose a template" /></SelectTrigger>
              <SelectContent>
                {setup.templates.map((t) => <SelectItem key={templateKey(t)} value={templateKey(t)}>{t.name} · {t.language} · {isMarketing(t) ? 'Marketing' : 'Utility'}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          {template && (
            <>
              {mediaHeader && (
                <Field label={`Header ${mediaHeader.toLowerCase()}`}>
                  <div className="flex items-center gap-2">
                    <Input type="file" aria-label={`Header ${mediaHeader.toLowerCase()}`} accept={HEADER_ACCEPT[mediaHeader]} disabled={uploadingMedia} onChange={(e) => uploadMedia(e.target.files[0])} />
                    {uploadingMedia && <Spinner />}
                  </div>
                </Field>
              )}
              {slots.map((slot) => {
                const mapping = valueOf(values, slot);
                const change = (next) => setValues((current) => withValue(current, slot, { ...mapping, ...next }));
                return (
                  <Field key={`${slot.section}:${slot.key}`} label={slot.label} hint={mapping.source === 'name' ? '"there" is used when a contact has no name.' : mapping.source === 'list' ? `Column "${slot.column}" of your list.` : undefined}>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <Select value={mapping.source} onValueChange={(source) => change({ source })}>
                        <SelectTrigger aria-label={`Source of ${slot.label}`}><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {Object.entries(SOURCE_LABELS).filter(([key]) => key !== 'list' || slot.column).map(([key, text]) => (
                            <SelectItem key={key} value={key} disabled={key === 'list' && !isList}>{text}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {mapping.source === 'custom' && <Input aria-label={`Text for ${slot.label}`} value={mapping.value} maxLength={1024} placeholder={slot.sample || 'Type the text'} onChange={(e) => change({ value: e.target.value })} />}
                    </div>
                  </Field>
                );
              })}
              <TemplatePreview template={previewShape(template, values, media?.name)} compact />
            </>
          )}
        </Card>
      </div>

      {error && <Alert>{error}</Alert>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={busy || checking || uploadingMedia}>{busy && !review ? <Spinner /> : sendType === 'now' ? <FiSend /> : <FiClock />} Review</Button>
      </div>

      <Dialog open={Boolean(review)} onOpenChange={(open) => !open && !busy && setReview(null)}>
        {p && (
          <DialogContent className="sm:max-w-[560px]">
            <DialogHeader>
              <DialogTitle>Review before sending</DialogTitle>
              <DialogDescription>Nothing has been sent yet.</DialogDescription>
            </DialogHeader>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg border border-green-200 bg-green-50 p-3"><div className="text-2xl font-bold text-green-700">{formatNumber(p.audience.will_send)}</div><div className="text-xs text-muted-foreground">will receive it</div></div>
              <div className="rounded-lg border border-border bg-muted/40 p-3"><div className="text-2xl font-bold">{formatNumber(p.audience.total)}</div><div className="text-xs text-muted-foreground">in this audience</div></div>
            </div>
            {skipped > 0 && (
              <p className="text-[13px] text-muted-foreground">
                Skipped: {[
                  [p.audience.left_out.no_consent, 'have not agreed to marketing messages'],
                  [p.audience.left_out.opted_out, 'asked to stop'],
                  [p.audience.left_out.invalid_phone, 'have no valid number'],
                ].filter(([n]) => n).map(([n, text]) => `${formatNumber(n)} ${text}`).join(', ')}.
              </p>
            )}
            {p.template && <div className="flex flex-wrap items-center gap-2 text-[13px]">Template <strong>{p.template.name}</strong> <Badge variant={isMarketing(p.template) ? 'warning' : 'info'}>{isMarketing(p.template) ? 'Marketing' : 'Utility'}</Badge></div>}
            {p.sample.map((example) => (
              <div key={example.phone + example.name} className="rounded-lg border border-green-200 bg-green-50 p-3">
                <div className="text-xs text-muted-foreground">To {example.name || 'a contact'} ({example.phone})</div>
                <div className="mt-1 text-[13px] break-words whitespace-pre-wrap">{example.message}</div>
              </div>
            ))}
            <p className="text-[13px] text-muted-foreground">
              {p.schedule.immediate ? 'Starts within a few seconds of confirming.' : `Sends automatically on ${p.schedule.local} IST.`}
              {p.sending.connected && ` Today's limit: ${formatNumber(p.sending.used_today)} of ${formatNumber(p.sending.daily_limit)} used.`}
            </p>
            {p.warnings.map((text) => <Alert key={text} tone="amber">{text}</Alert>)}
            {p.blockers.map((text) => <Alert key={text}>{text}</Alert>)}
            {p.can_send && p.sending.over_limit && (
              <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-[13px]">
                <input type="checkbox" className="mt-0.5" checked={sendRestLater} onChange={(e) => setSendRestLater(e.target.checked)} />
                <span>Send {formatNumber(p.sending.available_on_send_day)} {p.schedule.immediate ? 'today' : 'on that day'} and the other {formatNumber(p.sending.overflow)} automatically on the following days.</span>
              </label>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" disabled={busy} onClick={() => setReview(null)}>Go back and edit</Button>
              <Button type="button" onClick={confirmSend} disabled={busy || !p.can_send || (p.sending.over_limit && !sendRestLater)}>
                {busy && <Spinner />} {p.schedule.immediate ? 'Confirm and send' : 'Confirm and schedule'}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </form>
  );
};

export default CampaignForm;
