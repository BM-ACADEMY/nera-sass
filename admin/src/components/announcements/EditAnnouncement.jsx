import React, { useEffect, useRef, useState } from 'react';
import { FiUploadCloud } from 'react-icons/fi';
import axiosClient from '../../api/axiosClient';
import { logoUrl as fileUrl } from '../../theme/runtime';
import { Choice } from '../customization/controls';
import { FormField } from '../FormField';
import { errorText } from '../payments/paymentCells';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { cn } from '@/lib/utils';
import { AUDIENCES, FREQUENCIES, bodyOf, draftOf, linkError } from './announcementRules';

const TYPES = ['image/png', 'image/jpeg', 'image/webp'];

/** Reads a chosen file: { file, url, width, height } or an error text. */
async function readImage(file) {
  if (!TYPES.includes(file.type)) throw new Error('Use a PNG, JPG or WebP image.');
  if (file.size > 5 * 1024 * 1024) throw new Error('The image is larger than 5 MB.');
  const url = URL.createObjectURL(file);
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
  } catch {
    URL.revokeObjectURL(url);
    throw new Error('This image could not be opened. Try another one.');
  }
  return { file, url, width: image.naturalWidth, height: image.naturalHeight };
}

// Create or change one announcement. `row` is null for a new one.
const EditAnnouncement = ({ row, onClose, onSaved }) => {
  const [id, setId] = useState(row?.id ?? null); // set once the row exists, so a failed image upload can be tried again
  const [draft, setDraft] = useState(() => draftOf(row));
  const [picked, setPicked] = useState(null);
  const [imageError, setImageError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const input = useRef(null);
  const set = (key) => (value) => setDraft((d) => ({ ...d, [key]: value }));
  useEffect(() => () => { if (picked) URL.revokeObjectURL(picked.url); }, [picked]);

  const choose = async (file) => {
    if (!file) return;
    setImageError('');
    try { setPicked(await readImage(file)); } catch (err) { setImageError(err.message); }
    if (input.current) input.current.value = '';
  };

  const badLink = linkError(draft.link);
  const badDates = draft.starts_on && draft.ends_on && draft.ends_on < draft.starts_on ? 'The last day is before the first day.' : '';
  const save = async (event) => {
    event.preventDefault();
    if (badLink || badDates || busy) return;
    setBusy(true);
    setError('');
    try {
      const body = bodyOf(draft);
      let saved = (await (id ? axiosClient.patch(`/admin/announcements/${id}`, body) : axiosClient.post('/admin/announcements', body))).data.announcement;
      setId(saved.id);
      if (picked) {
        const form = new FormData();
        form.append('image', picked.file);
        saved = (await axiosClient.put(`/admin/announcements/${saved.id}/image`, form, { headers: { 'Content-Type': 'multipart/form-data' } })).data.announcement;
      }
      onSaved(saved);
    } catch (err) {
      setError(errorText(err, 'Could not save. Please try again.'));
      setBusy(false);
    }
  };

  const shown = picked?.url || (row?.image && fileUrl(row.image.small));
  // Closing after a failed upload: the list still has to show the saved row.
  const close = () => { if (!busy) { if (id && !row) onSaved(null); else onClose(); } };

  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent className="sm:max-w-[640px]">
        <DialogHeader>
          <DialogTitle>{row ? 'Edit announcement' : 'New announcement'}</DialogTitle>
          <DialogDescription>{['live', 'scheduled'].includes(row?.status) ? 'This one is published: changes show to customers at once.' : 'Saved as a draft. Customers see it only after you publish it.'}</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="flex flex-col gap-5">
          <FormField label="Title" htmlFor="an-title" hint="For your team only. Customers do not see it.">
            <Input id="an-title" value={draft.title} maxLength={120} required autoFocus onChange={(e) => set('title')(e.target.value)} />
          </FormField>

          <FormField label="Image" htmlFor="an-image" error={imageError} hint="PNG, JPG or WebP up to 5 MB, best at 1280 px wide. A 4:3 or 16:9 picture fits phones and computers well.">
            <label
              onDragOver={(e) => { e.preventDefault(); setOver(true); }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => { e.preventDefault(); setOver(false); choose(e.dataTransfer.files[0]); }}
              className={cn('flex min-h-32 cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden rounded-xl border border-dashed p-3 text-sm text-muted-foreground has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50', over ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/60')}
            >
              {shown ? <img src={shown} alt="" className="max-h-52 max-w-full rounded-lg object-contain" /> : <FiUploadCloud className="size-6" />}
              <span>{shown ? 'Drop or choose another image' : 'Drop an image here or choose one'}</span>
              <input id="an-image" ref={input} type="file" accept={TYPES.join(',')} className="sr-only" onChange={(e) => choose(e.target.files[0])} />
            </label>
          </FormField>

          <FormField label="Image description" htmlFor="an-alt" hint="Read out to people who cannot see the image. Include the words that are in it.">
            <Input id="an-alt" value={draft.alt} maxLength={300} required onChange={(e) => set('alt')(e.target.value)} />
          </FormField>

          <FormField label="Link (optional)" htmlFor="an-link" error={badLink} hint="https://… opens in a new tab. A page of the customer panel starts with /, such as /billing.">
            <Input id="an-link" value={draft.link} maxLength={500} aria-invalid={Boolean(badLink)} onChange={(e) => set('link')(e.target.value)} />
          </FormField>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <FormField label="First day" htmlFor="an-start" hint="Starts at midnight, India time.">
              <Input id="an-start" type="date" value={draft.starts_on} onChange={(e) => set('starts_on')(e.target.value)} />
            </FormField>
            <FormField label="Last day" htmlFor="an-end" error={badDates} hint="Shown until the end of this day.">
              <Input id="an-end" type="date" value={draft.ends_on} min={draft.starts_on || undefined} aria-invalid={Boolean(badDates)} onChange={(e) => set('ends_on')(e.target.value)} />
            </FormField>
          </div>

          <FormField label="Who sees it"><Choice label="Who sees it" value={draft.audience} options={AUDIENCES} onChange={set('audience')} /></FormField>
          <div className="flex flex-wrap items-start gap-5">
            <FormField label="How often"><Choice label="How often" value={draft.frequency} options={FREQUENCIES} onChange={set('frequency')} /></FormField>
            {draft.frequency === 'login' && (
              <FormField label="At most, per person" htmlFor="an-max" className="w-40">
                <Input id="an-max" type="number" min={1} max={50} step={1} required value={draft.max_times} onChange={(e) => set('max_times')(e.target.value)} />
              </FormField>
            )}
          </div>

          {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={close}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy && <Spinner />} {busy ? 'Saving…' : 'Save'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default EditAnnouncement;
