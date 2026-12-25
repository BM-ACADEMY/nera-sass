import { useState } from 'react';
import toast from 'react-hot-toast';
import { FiDownload, FiSearch, FiTrash2 } from 'react-icons/fi';
import { api } from '../../services/api.js';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { FormRow, SettingsPageHeader } from './SettingsKit.jsx';

// Export and deletion of customer data. Works without a plan too, when the
// Leads page is locked. The server checks the role and records every use.
export function DataSection() {
  const [phone, setPhone] = useState('');
  const [found, setFound] = useState(null);
  const [busy, setBusy] = useState('');
  const [erasing, setErasing] = useState(null);
  const [confirm, setConfirm] = useState('');

  const act = async (key, work) => {
    setBusy(key);
    try { await work(); } catch (err) { toast.error(err.message); } finally { setBusy(''); }
  };
  const find = (event) => {
    event.preventDefault();
    return act('find', async () => setFound((await api.get(`/contacts/find?phone=${encodeURIComponent(phone)}`)).contacts));
  };
  const download = (key, path, name) => act(key, () => api.downloadCsv(path, `getnera-${name}-${new Date().toLocaleDateString('en-CA')}.csv`));
  const erase = () => act('erase', async () => {
    await api.post(`/contacts/${erasing.id}/erase`, { confirm });
    toast.success("This contact's data was deleted.");
    setFound((rows) => rows.filter((row) => row.id !== erasing.id));
    setErasing(null);
  });

  return (
    <>
      <SettingsPageHeader section="data" />
      <div className="flex flex-col gap-5">
        <Card className="gap-4 rounded-2xl p-5 shadow-xs">
          <div>
            <h3 className="font-semibold text-slate-900">Your whole workspace</h3>
            <p className="mt-0.5! text-sm text-muted-foreground">Every contact and every message as a CSV file.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {[['contacts', 'Contacts'], ['messages', 'Messages']].map(([part, label]) => (
              <Button key={part} variant="outline" disabled={Boolean(busy)} onClick={() => download(part, `/api/data-export/workspace.csv?part=${part}`, part)}>
                {busy === part ? <Spinner /> : <FiDownload />} {label}
              </Button>
            ))}
          </div>
        </Card>
        <Card className="gap-4 rounded-2xl p-5 shadow-xs">
          <div>
            <h3 className="font-semibold text-slate-900">One contact</h3>
            <p className="mt-0.5! text-sm text-muted-foreground">Someone asks for their data, or asks you to delete it? Find them by phone number.</p>
          </div>
          <form onSubmit={find} className="flex flex-wrap items-end gap-2">
            <FormRow label="Phone number" htmlFor="contact-phone">
              <Input id="contact-phone" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98765 43210" className="w-56 max-w-full" />
            </FormRow>
            <Button type="submit" variant="outline" disabled={Boolean(busy) || phone.replace(/\D/g, '').length < 7}>{busy === 'find' ? <Spinner /> : <FiSearch />} Find</Button>
          </form>
          {found && (found.length === 0 ? <p className="text-sm text-muted-foreground" role="status">No contact has this phone number.</p> : (
            <ul className="divide-y divide-border">
              {found.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center gap-3 py-3">
                  <div className="min-w-0 flex-1 basis-40">
                    <div className="truncate text-sm font-medium">{row.name || 'No name'}</div>
                    <div className="text-xs text-muted-foreground">{row.phone}</div>
                  </div>
                  <Button size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => download(`c${row.id}`, `/api/contacts/${row.id}/export.csv`, `contact-${row.id}`)}>{busy === `c${row.id}` ? <Spinner /> : <FiDownload />} Export</Button>
                  <Button size="sm" variant="destructive" disabled={Boolean(busy)} onClick={() => { setConfirm(''); setErasing(row); }}><FiTrash2 /> Delete data</Button>
                </li>
              ))}
            </ul>
          ))}
        </Card>
      </div>
      {erasing && (
        <Dialog open onOpenChange={(open) => { if (!open && !busy) setErasing(null); }}>
          <DialogContent className="max-w-md gap-4 p-5 sm:p-6">
            <DialogTitle>Delete the data of {erasing.name || erasing.phone}?</DialogTitle>
            <DialogDescription>Their messages, notes and files are deleted for good. This cannot be undone.</DialogDescription>
            <FormRow label="Type DELETE to confirm" htmlFor="erase-confirm"><Input id="erase-confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" /></FormRow>
            <div className="flex justify-end gap-2">
              <Button variant="outline" disabled={Boolean(busy)} onClick={() => setErasing(null)}>Keep it</Button>
              <Button variant="destructive" disabled={confirm !== 'DELETE' || Boolean(busy)} onClick={erase}>{busy === 'erase' ? <Spinner /> : <FiTrash2 />} Delete</Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
