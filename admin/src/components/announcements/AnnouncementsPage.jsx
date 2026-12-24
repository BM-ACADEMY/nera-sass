import React, { useCallback, useEffect, useState } from 'react';
import { FiEdit2, FiEye, FiImage, FiPlus, FiRefreshCw, FiSend, FiSquare } from 'react-icons/fi';
import { toast } from 'sonner';
import axiosClient from '../../api/axiosClient';
import AnnouncementPopup from '../../theme/AnnouncementPopup';
import { logoUrl as fileUrl } from '../../theme/runtime';
import ConfirmDialog from '../ConfirmDialog';
import { Empty, ErrorCard, PageHeader, Panel, TableSkeleton } from '../layout/PageKit';
import { errorText } from '../payments/paymentCells';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { AUDIENCES } from './announcementRules';
import EditAnnouncement from './EditAnnouncement';

const STATUS = { draft: ['Draft', 'muted'], scheduled: ['Scheduled', 'info'], live: ['Live', 'success'], ended: ['Ended', 'secondary'] };
const dayText = (day) => (day ? new Date(`${day}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : 'no date');
const how = (row) => (row.frequency === 'once' ? 'Once only' : `Once per login, at most ${row.max_times} ${row.max_times === 1 ? 'time' : 'times'}`);
const count = (n) => n.toLocaleString('en-IN');

const Row = ({ row, onEdit, onPreview, onAction }) => {
  const [label, tone] = STATUS[row.status];
  const running = row.status === 'live' || row.status === 'scheduled';
  return (
    <li className="flex flex-col gap-4 px-5 py-5 sm:flex-row sm:px-6" aria-label={row.title}>
      <div className="grid h-24 w-40 shrink-0 place-items-center overflow-hidden rounded-lg border border-border bg-muted/50">
        {row.image ? <img src={fileUrl(row.image.small)} alt="" loading="lazy" className="size-full object-contain" /> : <FiImage className="size-6 text-muted-foreground" aria-label="No image yet" />}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2"><h3 className="min-w-0 font-semibold break-words text-slate-900">{row.title}</h3><Badge variant={tone}>{label}</Badge></div>
          <p className="mt-1 text-[13px] text-muted-foreground">
            {row.starts_on || row.ends_on ? `${dayText(row.starts_on)} to ${dayText(row.ends_on)}` : 'No dates yet'}. {Object.fromEntries(AUDIENCES)[row.audience]}. {how(row)}.
          </p>
          {row.link && <p className="mt-0.5 truncate text-[13px] text-muted-foreground" title={row.link}>Link: {row.link}</p>}
        </div>
        <dl className="flex flex-wrap gap-x-6 gap-y-1 text-[13px]">
          {[['Saw it', row.counts.seen], ['Closed it', row.counts.closed], ['Clicked the link', row.counts.clicked]].map(([name, n]) => (
            <div key={name} className="flex gap-1.5"><dt className="text-muted-foreground">{name}</dt><dd className="font-semibold tabular-nums">{count(n)}</dd></div>
          ))}
        </dl>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={onEdit}><FiEdit2 /> Edit</Button>
          <Button size="sm" variant="outline" disabled={!row.image} onClick={onPreview}><FiEye /> Preview</Button>
          {running ? (
            <>
              <Button size="sm" variant="outline" onClick={() => onAction('show-again')}><FiRefreshCw /> Show again to everyone</Button>
              <Button size="sm" variant="outline" className="text-destructive" onClick={() => onAction('stop')}><FiSquare /> Stop now</Button>
            </>
          ) : <Button size="sm" onClick={() => onAction('publish')}><FiSend /> Publish</Button>}
        </div>
      </div>
    </li>
  );
};

const ACTIONS = {
  publish: { title: 'Publish this announcement?', description: (row) => `Customers see it from ${dayText(row.starts_on)} to ${dayText(row.ends_on)}.`, actionLabel: 'Publish', done: 'Published' },
  stop: { title: 'Stop this announcement now?', description: () => 'Customers no longer see it from now on. You can publish it again later.', actionLabel: 'Stop now', destructive: true, done: 'Stopped' },
  'show-again': { title: 'Show it again to everyone?', description: () => 'People who closed it or clicked the link see it again, and their number of times starts from zero.', actionLabel: 'Show again', done: 'It shows again to everyone' },
};

// Announcements: image banners shown to customers in their panel.
const AnnouncementsPage = () => {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(undefined); // undefined: closed, null: new
  const [preview, setPreview] = useState(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [confirm, setConfirm] = useState(null);

  const load = useCallback(async () => {
    setError('');
    try {
      setRows((await axiosClient.get('/admin/announcements')).data.announcements);
    } catch (err) {
      setError(errorText(err, 'Check your connection and try again.'));
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const act = (row, name) => {
    const { done, description, ...texts } = ACTIONS[name];
    setConfirm({
      ...texts,
      description: description(row),
      run: async () => {
        try {
          await axiosClient.post(`/admin/announcements/${row.id}/${name}`, {});
          toast.success(done);
        } catch (err) {
          toast.error(errorText(err, 'That did not work. Please try again.'));
        }
        await load();
      },
    });
  };

  return (
    <>
      <PageHeader title="Announcements" text="A picture that opens once in the customer panel after signing in. Only one is live at a time for the same people.">
        <Button onClick={() => setEditing(null)}><FiPlus /> New announcement</Button>
      </PageHeader>
      {error && <ErrorCard title="Could not load the announcements" error={error} onRetry={load} />}
      {(rows || !error) && (
        <Panel>
          {!rows ? <TableSkeleton rows={3} /> : !rows.length
            ? <Empty title="No announcements yet" text="Create one to tell customers about an offer, a new feature or a holiday." />
            : <ul className="divide-y divide-border">{rows.map((row) => <Row key={row.id} row={row} onEdit={() => setEditing(row)} onPreview={() => { setPreview(row); setPreviewOpen(true); }} onAction={(name) => act(row, name)} />)}</ul>}
        </Panel>
      )}
      {editing !== undefined && <EditAnnouncement row={editing} onClose={() => setEditing(undefined)} onSaved={(saved) => { setEditing(undefined); if (saved) toast.success('Saved'); load(); }} />}
      {preview && (
        <AnnouncementPopup open={previewOpen} image={{ ...preview.image, small: fileUrl(preview.image.small), large: fileUrl(preview.image.large) }} alt={preview.alt} link={preview.link}
          onClose={() => setPreviewOpen(false)} onLink={(event) => { event.preventDefault(); setPreviewOpen(false); }} />
      )}
      <ConfirmDialog confirm={confirm} onClose={() => setConfirm(null)} />
    </>
  );
};

export default AnnouncementsPage;
