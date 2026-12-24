import { useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { FiFileText, FiImage, FiPaperclip, FiX } from 'react-icons/fi';
import { api } from '../../services/api.js';
import { FILE_TYPES, STATUS_BADGE, STATUS_LABELS, fileSize, filesProblem } from './supportPolicy.js';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

export const StatusBadge = ({ status }) => <Badge variant={STATUS_BADGE[status] || 'muted'}>{STATUS_LABELS[status] || status}</Badge>;

const FileIcon = ({ mime }) => (mime === 'application/pdf' ? <FiFileText className="shrink-0" /> : <FiImage className="shrink-0" />);

// Chooses files for a new ticket or a reply.
export function FilePicker({ files, onChange, disabled }) {
  const input = useRef(null);
  const add = (event) => {
    const next = [...files, ...event.target.files];
    event.target.value = '';
    const problem = filesProblem(next);
    if (problem) toast.error(problem);
    else onChange(next);
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input ref={input} type="file" multiple hidden accept={FILE_TYPES.join(',')} onChange={add} aria-label="Attach files" />
      <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={() => input.current.click()}><FiPaperclip /> Attach files</Button>
      {files.length === 0 && <span className="text-xs text-muted-foreground">Images or PDF, 5 MB each</span>}
      {files.map((file, index) => (
        <span key={`${file.name}-${index}`} className="flex max-w-56 items-center gap-1.5 rounded-md border border-border bg-muted px-2 py-1 text-xs">
          <FileIcon mime={file.type} />
          <span className="truncate">{file.name}</span>
          <button type="button" disabled={disabled} aria-label={`Remove ${file.name}`} className="cursor-pointer text-muted-foreground hover:text-foreground" onClick={() => onChange(files.filter((_, i) => i !== index))}><FiX /></button>
        </span>
      ))}
    </div>
  );
}

// Files of a sent message. They need the sign-in, so they are fetched, not linked.
export function Attachments({ ticketId, files }) {
  const [busy, setBusy] = useState('');
  if (!files.length) return null;
  const download = async (file) => {
    setBusy(file.id);
    try {
      await api.downloadSupportFile(ticketId, file);
    } catch (err) {
      toast.error(err.message || 'Could not download the file.');
    } finally {
      setBusy('');
    }
  };
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {files.map((file) => (
        <button key={file.id} type="button" disabled={busy === file.id} onClick={() => download(file)} title={`Download ${file.name}`}
          className="flex max-w-64 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-card px-2 py-1 text-xs text-foreground hover:bg-muted disabled:opacity-60">
          <FileIcon mime={file.mime} />
          <span className="truncate">{file.name}</span>
          <span className="shrink-0 text-muted-foreground">{fileSize(file.size)}</span>
        </button>
      ))}
    </div>
  );
}
