import { useRef, useState } from 'react';
import { Play } from 'lucide-react';
import { campaignsApi } from '../../services/campaignsApi.js';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Spinner } from '@/components/ui/spinner';
import { formatNumber, friendlyError } from './helpers.js';

// The button under each question of the server; other refusals have none.
const ANSWERS = { CONFIRM_OLD_CAMPAIGN: 'Yes, resume it', DAILY_LIMIT_EXCEEDED: 'Resume, send the rest later', HEADER_MEDIA_EXPIRED: 'Choose the file' };

/**
 * Starts a paused campaign again. The server checks everything as it is now and
 * asks back when the campaign is old (more than 7 days), when today's limit is
 * too small for the people left, or when the header file has to be chosen again.
 */
export default function ResumeDialog({ campaign, accept, onClose, onResumed }) {
  const [asked, setAsked] = useState(null); // the server's question: { code, message, ... }
  const [agreed, setAgreed] = useState({});
  const [busy, setBusy] = useState(false);
  const file = useRef(null);

  const send = async (more = {}) => {
    const body = { ...agreed, ...more };
    setAgreed(body);
    setBusy(true);
    try {
      onResumed(await campaignsApi.resume(campaign.id, body));
    } catch (err) {
      setAsked({ code: err.code, message: friendlyError(err, 'Could not resume the campaign. Please try again in a few minutes.') });
      setBusy(false);
    }
  };
  const chooseFile = async (chosen) => {
    setBusy(true);
    try {
      const media = await campaignsApi.uploadHeaderMedia({ file: chosen, clientId: campaign.client_id, format: campaign.header_format });
      await send({ header_media_id: media.media_id });
    } catch (err) {
      setAsked({ code: 'HEADER_MEDIA_EXPIRED', message: friendlyError(err, 'Could not upload the file. Please try again.') });
      setBusy(false);
    }
  };

  const label = asked ? ANSWERS[asked.code] : 'Resume';
  const go = () => {
    if (asked?.code === 'HEADER_MEDIA_EXPIRED') file.current?.click();
    else send(asked?.code === 'CONFIRM_OLD_CAMPAIGN' ? { confirm_old: true } : asked ? { send_rest_later: true } : {});
  };
  const left = Number(campaign.paused_count || 0);

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent className="max-w-md gap-4 p-5 sm:p-6">
        <DialogTitle>Resume "{campaign.name}"?</DialogTitle>
        <DialogDescription className="sr-only">Sends the messages that are still waiting.</DialogDescription>
        {asked ? <p role="alert" className="text-sm">{asked.message}</p> : (
          <p className="text-sm text-muted-foreground">
            {left ? `${formatNumber(left)} ${left === 1 ? 'person is' : 'people are'} still waiting for this message.` : 'Nobody has received this campaign yet.'} People who already got it, or who asked you to stop, are left out.
          </p>
        )}
        <input ref={file} type="file" accept={accept} className="hidden" onChange={(e) => { const chosen = e.target.files?.[0]; e.target.value = ''; if (chosen) chooseFile(chosen); }} />
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" disabled={busy} onClick={onClose}>{label ? 'Not now' : 'Close'}</Button>
          {label && <Button disabled={busy} onClick={go}>{busy ? <Spinner /> : <Play />} {label}</Button>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
