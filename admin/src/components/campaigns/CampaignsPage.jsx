import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { FiBarChart2, FiEdit2, FiPlus, FiRefreshCw, FiSend, FiSlash, FiTrash2 } from 'react-icons/fi';
import axiosClient from '../../api/axiosClient';
import { useLiveEvent } from '../../api/realtime';
import ConfirmDialog from '../ConfirmDialog';
import CampaignForm from './CampaignForm';
import CampaignReport from './CampaignReport';
import { STATUS_META, audienceText, errorText, formatNumber, formatTime, isActive, statusOf, toLocalInput } from './helpers';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

const sum = (campaigns, key) => campaigns.reduce((total, c) => total + c.counts[key], 0);

/** Campaigns: bulk template messages from the admin WhatsApp number. */
const CampaignsPage = ({ itemId, basePath }) => {
  const navigate = useNavigate();
  const [campaigns, setCampaigns] = useState(null);
  const [error, setError] = useState('');
  const [reportId, setReportId] = useState(null);
  const [edit, setEdit] = useState(null); // { id, name, scheduledAt, saving }
  const [confirm, setConfirm] = useState(null);

  const load = async () => {
    try {
      const { data } = await axiosClient.get('/admin/campaigns');
      setCampaigns(data.campaigns);
      setError('');
    } catch (err) {
      setError(errorText(err, 'Could not load campaigns.'));
    }
  };
  useEffect(() => { load(); }, []);

  // The server reports each sending round; several in a row load once.
  const reloadTimer = useRef(null);
  useLiveEvent('platform_campaigns:changed', () => {
    clearTimeout(reloadTimer.current);
    reloadTimer.current = setTimeout(load, 500);
  });
  useEffect(() => () => clearTimeout(reloadTimer.current), []);

  const run = async (request, done, failed) => {
    try {
      await request();
      toast.success(done);
    } catch (err) {
      toast.error(errorText(err, failed));
    }
    await load();
  };

  const askStop = (c) => setConfirm(c.status === 'running' ? {
    title: `Stop "${c.name}"?`, description: 'Messages already sent stay sent. Everyone still waiting will not get it.', actionLabel: 'Stop campaign', destructive: true,
    run: () => run(() => axiosClient.post(`/admin/campaigns/${c.id}/cancel`), 'Campaign stopped', 'Could not stop the campaign'),
  } : {
    title: `Cancel "${c.name}"?`, description: 'It has not started, so nothing will be sent.', actionLabel: 'Cancel campaign', destructive: true,
    run: () => run(() => axiosClient.post(`/admin/campaigns/${c.id}/cancel`), 'Campaign cancelled', 'Could not cancel the campaign'),
  });
  const askDelete = (c) => setConfirm({
    title: `Delete "${c.name}"?`, description: 'The campaign and its report are deleted. Messages already sent stay in WhatsApp Chat.', actionLabel: 'Delete campaign', destructive: true,
    run: () => run(() => axiosClient.delete(`/admin/campaigns/${c.id}`), 'Campaign deleted', 'Could not delete the campaign'),
  });
  const askRetry = (c) => setConfirm({
    title: `Try "${c.name}" again?`, description: 'It is sent to everyone it did not reach.', actionLabel: 'Send again',
    run: () => run(() => axiosClient.post(`/admin/campaigns/${c.id}/retry`), 'Campaign restarted', 'Could not restart the campaign'),
  });

  const saveEdit = async (e) => {
    e.preventDefault();
    setEdit({ ...edit, saving: true });
    try {
      await axiosClient.patch(`/admin/campaigns/${edit.id}`, { name: edit.name, scheduled_at: edit.scheduledAt });
      toast.success('Campaign updated');
      setEdit(null);
      load();
    } catch (err) {
      toast.error(errorText(err, 'Could not update the campaign'));
      setEdit({ ...edit, saving: false });
    }
  };

  if (itemId === 'new') {
    return (
      <CampaignForm
        onCancel={() => navigate(basePath)}
        onCreated={(campaign) => {
          toast.success(campaign.scheduled_at ? `Scheduled for ${formatTime(campaign.scheduled_at)}` : 'Campaign started');
          navigate(basePath);
          load();
          if (!campaign.scheduled_at) setReportId(campaign.id);
        }}
      />
    );
  }

  const newButton = <Button onClick={() => navigate(`${basePath}/new`)}><FiPlus /> New campaign</Button>;
  const delivered = campaigns ? sum(campaigns, 'delivered') : 0;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">Send an approved template from the Getnera WhatsApp number to many people, now or later.</p>
        {newButton}
      </div>

      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {!campaigns ? (!error && <Skeleton className="h-64 rounded-xl" />) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              ['Campaigns', formatNumber(campaigns.length)],
              ['Scheduled', formatNumber(campaigns.filter((c) => statusOf(c) === 'scheduled').length)],
              ['Messages sent', formatNumber(sum(campaigns, 'sent'))],
              ['Read rate', delivered ? `${Math.round((sum(campaigns, 'read') / delivered) * 100)}%` : '—'],
            ].map(([label, value]) => (
              <Card key={label} className="gap-1 px-5 py-4"><div className="text-xs text-muted-foreground">{label}</div><div className="text-xl font-bold tabular-nums">{value}</div></Card>
            ))}
          </div>

          <Card className="overflow-x-auto p-2">
            {!campaigns.length ? (
              <div className="flex flex-col items-center gap-2 px-6 py-14 text-center">
                <span className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground"><FiSend className="size-5" /></span>
                <div className="font-semibold">No campaigns yet</div>
                <p className="mb-2 max-w-md text-sm text-muted-foreground">Create your first campaign to message your contacts in bulk.</p>
                {newButton}
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>{['Campaign', 'Audience', 'Sent', 'Delivered', 'Read', 'Replied', 'Status', 'When', ''].map((h) => <TableHead key={h}>{h}</TableHead>)}</TableRow>
                </TableHeader>
                <TableBody>
                  {campaigns.map((c) => {
                    const status = statusOf(c);
                    const meta = STATUS_META[status] || { label: status, variant: 'muted' };
                    const waiting = status === 'scheduled';
                    return (
                      <TableRow key={c.id}>
                        <TableCell><div className="max-w-60 truncate font-semibold" title={c.name}>{c.name}</div><div className="text-xs text-muted-foreground">{c.template_name}</div></TableCell>
                        <TableCell><div className="max-w-44 truncate text-xs text-muted-foreground" title={audienceText(c.audience)}>{audienceText(c.audience)}</div></TableCell>
                        {['sent', 'delivered', 'read', 'replied'].map((key) => <TableCell key={key} className="tabular-nums">{formatNumber(c.counts[key])}</TableCell>)}
                        <TableCell>
                          <Badge variant={meta.variant}>{meta.label}</Badge>
                          {c.counts.failed > 0 && <div className="mt-1 text-xs text-red-600">{formatNumber(c.counts.failed)} failed</div>}
                        </TableCell>
                        <TableCell className="text-xs whitespace-nowrap text-muted-foreground">{formatTime(waiting ? c.scheduled_at : c.launched_at || c.created_at)}</TableCell>
                        <TableCell>
                          <div className="flex justify-end gap-1.5">
                            {waiting
                              ? <Button variant="outline" size="sm" onClick={() => setEdit({ id: c.id, name: c.name, scheduledAt: toLocalInput(c.scheduled_at), saving: false })}><FiEdit2 /> Edit</Button>
                              : <Button variant="outline" size="sm" onClick={() => setReportId(c.id)}><FiBarChart2 /> {isActive(c) ? 'Watch' : 'Report'}</Button>}
                            {c.status === 'failed' && <Button variant="outline" size="sm" onClick={() => askRetry(c)}><FiRefreshCw /> Retry</Button>}
                            {['scheduled', 'running'].includes(c.status)
                              ? <Button variant="outline" size="sm" className="text-red-600" onClick={() => askStop(c)}><FiSlash /> {c.status === 'running' ? 'Stop' : 'Cancel'}</Button>
                              : <Button variant="ghost" size="sm" aria-label={`Delete ${c.name}`} onClick={() => askDelete(c)}><FiTrash2 /></Button>}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </Card>
        </>
      )}

      <CampaignReport campaignId={reportId} onClose={() => setReportId(null)} />
      <ConfirmDialog confirm={confirm} onClose={() => setConfirm(null)} />

      <Dialog open={Boolean(edit)} onOpenChange={(open) => !open && setEdit(null)}>
        {edit && (
          <DialogContent>
            <form onSubmit={saveEdit} className="flex flex-col gap-4">
              <DialogHeader>
                <DialogTitle>Edit scheduled campaign</DialogTitle>
                <DialogDescription>You can change it until it starts.</DialogDescription>
              </DialogHeader>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="edit-name">Campaign name</Label>
                <Input id="edit-name" value={edit.name} maxLength={120} required onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="edit-time">Send on (India time)</Label>
                <Input id="edit-time" type="datetime-local" value={edit.scheduledAt} min={toLocalInput()} required onChange={(e) => setEdit({ ...edit, scheduledAt: e.target.value })} />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEdit(null)}>Close</Button>
                <Button type="submit" disabled={edit.saving}>{edit.saving && <Spinner />} Save changes</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
};

export default CampaignsPage;
