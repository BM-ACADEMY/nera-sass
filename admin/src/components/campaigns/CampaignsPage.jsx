/**
 * Campaigns: bulk template messages from the admin WhatsApp number. The same
 * design and rules as the customer panel's Campaigns page
 * (client/src/views/CampaignsView.jsx); only the audience differs: WhatsApp
 * Chat contacts instead of a workspace's leads.
 */
import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import {
  LuPlus as Plus, LuUpload as Upload, LuSend as Send, LuClock as Clock, LuTrash2 as Trash2, LuDownload as Download, LuRefreshCw as RefreshCw,
  LuFileSpreadsheet as FileSpreadsheet, LuCircleCheck as CheckCircle2, LuTriangleAlert as AlertTriangle, LuX as X, LuUsers as Users,
  LuGauge as Gauge, LuShieldCheck as ShieldCheck, LuPencil as Pencil, LuBan as Ban, LuChartColumn as BarChart3, LuInfo as Info,
  LuListChecks as ListChecks,
} from 'react-icons/lu';
import { useLiveEvent } from '../../api/realtime';
import { TableSkeleton } from '../layout/PageKit';
import campaignsApi from './campaignsApi';
import { ContactPicker } from './ContactPicker';
import { TestSendModal } from './TestSendModal';
import { ValuePicker } from './ValuePicker';
import {
  BRAND, C, NO_VALUES, SOURCE_GROUPS, SOURCE_HINTS, SOURCE_LABELS, STATUS_META, TIER_TEXT, audienceText, defaultValues, failureAdvice, formatLocalInput, formatNumber,
  formatTime, friendlyError, headerFormatOf, isActive, isMarketing, renderPreview, slotsOf, statusOf, templateKey, toLocalInput, valueOf, withValue,
} from './helpers';
import { Loader } from '@/components/ui/loader';
import { Spinner } from '@/components/ui/spinner';

// ── small presentational pieces ─────────────────────────────
const TONES = {
  blue: { fg: C.blue, bg: '#eff6ff', border: '#bfdbfe' },
  green: { fg: C.green, bg: '#f0fdf4', border: '#bbf7d0' },
  amber: { fg: '#b45309', bg: '#fffbeb', border: '#fde68a' },
  red: { fg: '#dc2626', bg: '#fef2f2', border: '#fecaca' },
  grey: { fg: C.muted, bg: '#f1f5f9', border: C.border },
  purple: { fg: C.purple, bg: '#f5f3ff', border: '#ddd6fe' },
};

const Pill = ({ tone = 'grey', children, style }) => (
  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: TONES[tone].bg, color: TONES[tone].fg, border: `1px solid ${TONES[tone].border}`, padding: '2px 8px', borderRadius: 999, fontSize: 11, fontWeight: 600, whiteSpace: 'nowrap', ...style }}>{children}</span>
);

const Card = ({ title, subtitle, icon: Icon, children, style, action }) => (
  <section style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, padding: 20, minWidth: 0, ...style }}>
    {title && (
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10, marginBottom: 16 }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
          {Icon && <span style={{ width: 30, height: 30, borderRadius: 8, background: C.accentDim, color: C.accent, display: 'grid', placeItems: 'center', flexShrink: 0 }}><Icon size={16} /></span>}
          <div>
            <h3 style={{ fontSize: 14, fontWeight: 700, color: C.text }}>{title}</h3>
            {subtitle && <p style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>{subtitle}</p>}
          </div>
        </div>
        {action}
      </div>
    )}
    {children}
  </section>
);

const Field = ({ label, hint, children, action }) => (
  <div style={{ marginBottom: 16 }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6 }}>
      <label style={{ fontSize: 12, color: C.text, fontWeight: 600 }}>{label}</label>
      {action}
    </div>
    {children}
    {hint && <p style={{ fontSize: 11, color: C.muted, marginTop: 5, lineHeight: 1.5 }}>{hint}</p>}
  </div>
);

const inputStyle = { width: '100%', background: C.surface, border: `1px solid ${C.border}`, borderRadius: 8, color: C.text, padding: '9px 11px', fontSize: 13, outline: 'none' };
const linkButton = { background: 'transparent', border: 'none', color: BRAND.text, fontSize: 12, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4, padding: 0 };
const secondaryButton = { background: C.surface, border: `1px solid ${C.border}`, color: C.text, padding: '9px 14px', borderRadius: 8, fontSize: 12, fontWeight: 600, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 };
const primaryButton = { whiteSpace: 'nowrap', flexShrink: 0, background: BRAND.fill, border: 'none', color: BRAND.onFill, padding: '10px 16px', borderRadius: 8, fontSize: 13, fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 };

const Modal = ({ label, children, maxWidth = 560 }) => (
  <div role="dialog" aria-label={label} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: 16 }}>
    <div className="cmp-pop" style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, width: '100%', maxWidth, maxHeight: '90vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 20px 50px rgba(15,23,42,.18)' }}>
      {children}
    </div>
  </div>
);

const ModalHeader = ({ title, subtitle, onClose, extra }) => (
  <div style={{ padding: '16px 20px', borderBottom: `1px solid ${C.border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <h3 style={{ fontSize: 16, fontWeight: 700, color: C.text }}>{title}</h3>
        {extra}
      </div>
      {subtitle && <p style={{ fontSize: 12, color: C.muted, marginTop: 3 }}>{subtitle}</p>}
    </div>
    {onClose && <button type="button" aria-label="Close" onClick={onClose} style={{ background: 'transparent', border: 'none', color: C.muted, padding: 4 }}><X size={18} /></button>}
  </div>
);

const Stat = ({ label, value, tone = 'grey', big }) => (
  <div style={{ background: TONES[tone].bg, border: `1px solid ${TONES[tone].border}`, borderRadius: 10, padding: big ? '12px 14px' : '10px 12px', minWidth: 0 }}>
    <div className="cmp-count" key={String(value)} style={{ fontSize: big ? 24 : 18, fontWeight: 700, color: TONES[tone].fg, lineHeight: 1.1 }}>{value}</div>
    <div style={{ fontSize: 11, color: C.muted, marginTop: 3 }}>{label}</div>
  </div>
);

const Bar = ({ parts, total, height = 10, animated }) => (
  <div style={{ display: 'flex', width: '100%', height, background: '#e2e8f0', borderRadius: 999, overflow: 'hidden' }} className={animated ? 'cmp-stripes' : undefined}>
    {parts.map(([value, color], i) => (
      <div key={i} style={{ width: `${total > 0 ? Math.min(100, (value / total) * 100) : 0}%`, background: color, transition: 'width .6s ease' }} />
    ))}
  </div>
);

const PAGE_CSS = `
.cmp-page button, .cmp-page label { cursor: pointer; }
.cmp-page button:disabled { cursor: not-allowed; }
@keyframes cmp-fade { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
@keyframes cmp-pulse { 0%, 100% { opacity: 1; } 50% { opacity: .35; } }
@keyframes cmp-spin { to { transform: rotate(360deg); } }
@keyframes cmp-stripes { from { background-position: 0 0; } to { background-position: 28px 0; } }
@keyframes cmp-fly { 0% { transform: translateX(-6px) translateY(3px); opacity: .4; } 50% { transform: translateX(4px) translateY(-3px); opacity: 1; } 100% { transform: translateX(-6px) translateY(3px); opacity: .4; } }
.cmp-pop { animation: cmp-fade .2s ease-out; position: relative; }
.cmp-count { animation: cmp-fade .35s ease-out; }
.cmp-pulse { animation: cmp-pulse 1.4s ease-in-out infinite; }
.cmp-spin { animation: cmp-spin .9s linear infinite; }
.cmp-fly { animation: cmp-fly 1.6s ease-in-out infinite; }
.cmp-stripes > div:first-child { background-image: linear-gradient(45deg, rgba(255,255,255,.25) 25%, transparent 25%, transparent 50%, rgba(255,255,255,.25) 50%, rgba(255,255,255,.25) 75%, transparent 75%, transparent) !important; background-size: 28px 28px; animation: cmp-stripes 1s linear infinite; }
@media (max-width: 520px) { .cmp-audience { grid-template-columns: 1fr !important; } }
.cmp-drop:hover { border-color: ${C.accent} !important; background: ${C.accentDim} !important; }
.cmp-create { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 18px; align-items: start; }
@media (max-width: 960px) { .cmp-create { grid-template-columns: 1fr; } }
@media (max-width: 768px) {
  .cmp-head { flex-direction: column; align-items: stretch !important; }
  .cmp-summary { grid-template-columns: 1fr !important; }
  .cmp-table { overflow-x: auto !important; }
  .cmp-table table { min-width: 700px; }
}
`;

const HEADER_ACCEPT = { IMAGE: 'image/jpeg,image/png', VIDEO: 'video/mp4', DOCUMENT: 'application/pdf' };
const REPORT_PAGE = 200;
const AUDIENCE_LIST = 'list';
const AUDIENCE_PICK = 'pick';

const MEDIA_HEADERS = ['IMAGE', 'VIDEO', 'DOCUMENT'];

// The server's campaign in the list's shape: its counts as plain columns.
const withCounts = (c) => ({ ...c, ...Object.fromEntries(Object.entries(c.counts || {}).map(([key, n]) => [`${key}_count`, n])) });

// One recipient as a report row. People still waiting have no row yet.
const logOf = (r) => ({
  id: r.wa_id,
  name: r.name,
  phone: r.wa_id,
  status: r.status === 'sent' ? (r.replied_at ? 'replied' : r.read_at ? 'read' : r.delivered_at ? 'delivered' : 'sent') : r.status === 'cancelled' ? 'skipped' : r.status,
  error_message: r.error,
  error_code: r.error_code,
  uncertain: r.uncertain,
  retry_after: r.retry_after,
  sent_at: r.sent_at || r.failed_at,
});

const CampaignsPage = ({ itemId, basePath }) => {
  const navigate = useNavigate();
  const tab = itemId === 'new' ? 'create' : 'list';
  const setTab = (next) => navigate(next === 'create' ? `${basePath}/new` : basePath);
  const [campaigns, setCampaigns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState('');

  // Form
  const [setup, setSetup] = useState(null); // { templates, audience, limit, own_phone }
  const [setupError, setSetupError] = useState('');
  const [name, setName] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [values, setValues] = useState(NO_VALUES);
  const [syncingTemplates, setSyncingTemplates] = useState(false);
  // Who gets it: '' (not chosen yet) | 'pick' | 'list' | 'label' | 'all'. Nothing is chosen for the user.
  const [audienceMode, setAudienceMode] = useState('');
  const [label, setLabel] = useState('');
  const [picked, setPicked] = useState([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const savedPick = useRef(null); // { key, id }
  const [sendType, setSendType] = useState('now');
  const [scheduledAt, setScheduledAt] = useState('');
  // Header file for image/video/document templates: { name, url, mediaId, uploading, error }
  const [headerMedia, setHeaderMedia] = useState(null);
  const headerInput = useRef(null);

  // Custom list
  const [listFile, setListFile] = useState(null);
  const [listCheck, setListCheck] = useState(null); // { summary } | { error, summary? }
  const [checkingList, setCheckingList] = useState(false);
  const [fileColumns, setFileColumns] = useState([]); // the uploaded file's own columns, offered for {{n}}
  const [dragOver, setDragOver] = useState(false);
  const savedList = useRef(null); // { key, id } so a re-review does not store the list twice
  const fileInput = useRef(null);

  // Review, sending and reports
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [previewState, setPreviewState] = useState(null);
  const [sendRestLater, setSendRestLater] = useState(false);
  const [progressView, setProgressView] = useState(null); // { id, name, progress }
  const [reportModal, setReportModal] = useState(null);
  const [campaignLogs, setCampaignLogs] = useState([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [reportFilter, setReportFilter] = useState('all');
  const [shownLogs, setShownLogs] = useState(REPORT_PAGE);
  const [retryInfo, setRetryInfo] = useState(null); // { ready, waiting, retry_at, needs_header_media }
  const [retrying, setRetrying] = useState(false);
  const retryMediaInput = useRef(null);
  const [testOpen, setTestOpen] = useState(false);
  const [deleteModal, setDeleteModal] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [editModal, setEditModal] = useState(null); // { campaign, name, scheduledAt, saving, error }
  const [cancelModal, setCancelModal] = useState(null);

  const { audience, limit } = setup || {};
  const labels = audience?.labels || [];
  const brandName = limit?.verified_name || 'Getnera';
  const campaignTemplates = setup?.templates || [];
  const selectedTemplate = campaignTemplates.find((t) => templateKey(t) === templateId);
  const slots = slotsOf(selectedTemplate);
  const headerFormat = headerFormatOf(selectedTemplate);
  const needsHeaderMedia = MEDIA_HEADERS.includes(headerFormat);
  const targetStatus = audienceMode;
  const isList = audienceMode === AUDIENCE_LIST;

  // ── data loading ──────────────────────────────────────────
  const fetchCampaigns = useCallback(async ({ quiet = false } = {}) => {
    try {
      const data = await campaignsApi.list();
      setCampaigns(data.campaigns.map(withCounts));
      setListError('');
    } catch (err) {
      if (!quiet) setListError(friendlyError(err, 'Could not load your campaigns. Please refresh the page.'));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadSetup = useCallback(async () => {
    try {
      setSetup(await campaignsApi.setup());
      setSetupError('');
    } catch (err) {
      setSetupError(friendlyError(err, 'Could not load templates and contacts. Please refresh the page.'));
    }
  }, []);

  useEffect(() => {
    fetchCampaigns();
    loadSetup();
  }, [fetchCampaigns, loadSetup]);

  // The server reports each sending round; several in a row load once.
  const reloadTimer = useRef(null);
  useLiveEvent('platform_campaigns:changed', () => {
    clearTimeout(reloadTimer.current);
    reloadTimer.current = setTimeout(() => fetchCampaigns({ quiet: true }), 500);
  });
  useEffect(() => () => clearTimeout(reloadTimer.current), []);

  const syncTemplates = async () => {
    setSyncingTemplates(true);
    try {
      await campaignsApi.syncTemplates();
      await loadSetup();
      toast.success('Templates synced from Meta');
    } catch (err) {
      toast.error(friendlyError(err, 'Could not sync templates from Meta. Please try again in a minute.'));
    } finally {
      setSyncingTemplates(false);
    }
  };

  const pickTemplate = (key) => {
    setTemplateId(key);
    setValues(defaultValues(campaignTemplates.find((t) => templateKey(t) === key)));
    setHeaderMedia(null);
  };

  const chooseMode = (mode) => {
    setAudienceMode(mode);
    if (mode === AUDIENCE_PICK && !picked.length) setPickerOpen(true);
  };

  // ── custom list ───────────────────────────────────────────
  // The sheet columns the message takes; typing a text does not re-check the list.
  const listColumns = JSON.stringify(slots.map((slot) => [slot, valueOf(values, slot)]).filter(([, v]) => v.source === 'list').map(([slot, v]) => [slot.column, v.column || null]));
  const usesListValues = listColumns !== '[]';
  const listKey = listFile ? `${listFile.name}:${listFile.size}:${listFile.lastModified}:${templateId}:${listColumns}` : '';

  const pickFile = (file) => {
    if (!file) return;
    setFileColumns([]);
    savedList.current = null;
    setListFile(file);
  };

  useEffect(() => {
    if (!listFile || !isList) return undefined;
    if (!/\.(csv|xlsx|xls)$/i.test(listFile.name)) {
      setListCheck({ error: 'Upload a .csv or .xlsx file.' });
      return undefined;
    }
    let stale = false;
    setCheckingList(true);
    setListCheck(null);
    campaignsApi.uploadList({ file: listFile, template: selectedTemplate, values, save: false })
      .then(({ summary }) => {
        if (stale) return;
        setListCheck({ summary });
        if (Array.isArray(summary?.columns)) setFileColumns(summary.columns);
      })
      .catch((err) => { if (!stale) setListCheck({ error: friendlyError(err, 'Could not read this list. Please try again.'), summary: err.summary }); })
      .finally(() => { if (!stale) setCheckingList(false); });
    return () => { stale = true; setCheckingList(false); };
  }, [listFile, isList, templateId, listColumns]); // eslint-disable-line react-hooks/exhaustive-deps

  // The header file goes to the number now; the campaign keeps its media id.
  const pickHeaderFile = async (file) => {
    if (!file) return;
    const url = headerFormat === 'DOCUMENT' ? null : URL.createObjectURL(file); // shown in the preview
    setHeaderMedia({ name: file.name, url, uploading: true });
    try {
      const data = await campaignsApi.uploadHeaderMedia({ file, format: headerFormat });
      setHeaderMedia({ name: file.name, url, mediaId: data.media_id });
    } catch (err) {
      setHeaderMedia({ name: file.name, error: friendlyError(err, 'Could not upload the file. Please try again.') });
    }
  };
  useEffect(() => () => { if (headerMedia?.url) URL.revokeObjectURL(headerMedia.url); }, [headerMedia?.url]);

  const downloadSample = async () => {
    try {
      await campaignsApi.downloadSample({ template: selectedTemplate, values });
    } catch (err) {
      toast.error(friendlyError(err, 'Could not download the sample file.'));
    }
  };

  // ── audience estimate (before the server preview) ─────────
  const estimate = useMemo(() => {
    if (audienceMode === AUDIENCE_PICK) return picked.length || null;
    if (audienceMode === AUDIENCE_LIST) return listCheck?.summary?.ready ?? null;
    if (audienceMode === 'label') return audience?.labels.find((l) => l.name === label)?.count ?? null;
    return audienceMode === 'all' ? audience?.total ?? null : null;
  }, [audience, audienceMode, label, listCheck, picked]);

  const limitLeft = limit?.connected ? limit.remaining_today : null;
  const overToday = sendType === 'now' && limitLeft != null && estimate != null && estimate > limitLeft;

  // ── submit: preview, then confirm ─────────────────────────
  // What both a test and the campaign need: template, its values and header file.
  const validateMessage = () => {
    if (!limit) return setupError || 'Templates are still loading. One moment.';
    if (!limit.connected) return 'Pick the admin WhatsApp number in WhatsApp Numbers first.';
    if (!selectedTemplate) return 'Choose an approved template.';
    for (const slot of slots) {
      const { source, value } = valueOf(values, slot);
      if (source === 'custom' && !value?.trim()) return `Fill in the value for ${slot.title} in the ${{ header: 'header', body: 'message', buttons: 'buttons' }[slot.section]}.`;
    }
    if (needsHeaderMedia) {
      if (headerMedia?.uploading) return 'The header file is still uploading. One moment.';
      if (!headerMedia?.mediaId) return `This template has a header ${headerFormat.toLowerCase()}. Upload it before sending.`;
    }
    return '';
  };
  const validateForm = () => {
    if (!name.trim()) return 'Give the campaign a name.';
    const messageProblem = validateMessage();
    if (messageProblem) return messageProblem;
    if (usesListValues && !isList) return 'This message takes a value from an uploaded list. Choose "Upload a list" or pick another value.';
    if (!audienceMode) return 'Choose who should receive it.';
    if (audienceMode === 'label' && !label) return 'Choose a label.';
    if (audienceMode === AUDIENCE_PICK && !picked.length) return 'Select at least one contact.';
    if (isList) {
      if (!listFile) return 'Upload your contact list.';
      if (checkingList) return 'Your list is still being checked. One moment.';
      if (!listCheck?.summary?.ready) return listCheck?.error || 'Your list has no contacts that can be used.';
    }
    if (sendType === 'later') {
      if (!scheduledAt) return 'Pick the date and time to send.';
      if (scheduledAt < toLocalInput()) return 'The scheduled time has already passed. Pick a time in the future.';
    }
    return '';
  };

  const messagePayload = () => ({
    template_name: selectedTemplate.name,
    template_language: selectedTemplate.language,
    values,
    header_media_id: needsHeaderMedia ? headerMedia?.mediaId : null,
  });

  const openTest = () => {
    const problem = validateMessage();
    setFormError(problem);
    if (!problem) setTestOpen(true);
  };

  // Picked contacts and an uploaded list are stored once; the campaign keeps the id.
  const savedAudience = async () => {
    if (audienceMode === AUDIENCE_PICK) {
      const ids = picked.map((contact) => contact.id).sort((a, b) => a - b);
      const key = ids.join(',');
      if (savedPick.current?.key !== key) savedPick.current = { key, id: (await campaignsApi.saveSelected(ids)).list_id };
      return savedPick.current.id;
    }
    if (!isList) return null;
    if (savedList.current?.key !== listKey) {
      const saved = await campaignsApi.uploadList({ file: listFile, template: selectedTemplate, values, save: true });
      savedList.current = { key: listKey, id: saved.list_id };
    }
    return savedList.current.id;
  };

  const handleReview = async (e) => {
    e.preventDefault();
    const problem = validateForm();
    setFormError(problem);
    if (problem) return;
    setSubmitting(true);
    try {
      const payload = {
        name: name.trim(),
        ...messagePayload(),
        audience: { kind: audienceMode, label, list_id: await savedAudience() },
        // A wall-clock time: the server reads it as India time.
        scheduled_at: sendType === 'later' ? scheduledAt : null,
      };
      const { preview } = await campaignsApi.preview(payload);
      setSendRestLater(false);
      setPreviewState({ data: preview, payload });
    } catch (err) {
      setFormError(friendlyError(err, 'Could not prepare the campaign. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  const resetForm = () => {
    setName('');
    setTemplateId('');
    setValues(NO_VALUES);
    setHeaderMedia(null);
    setLabel('');
    setListFile(null);
    setListCheck(null);
    setFileColumns([]);
    savedList.current = null;
    setAudienceMode('');
    setPicked([]);
    savedPick.current = null;
    setSendType('now');
    setScheduledAt('');
    setFormError('');
  };

  const handleConfirmSend = async () => {
    const p = previewState?.data;
    if (!p?.can_send || (p.sending?.over_limit && !sendRestLater)) return;
    setSubmitting(true);
    try {
      const { campaign } = await campaignsApi.create({ ...previewState.payload, preview_confirmed: true, send_rest_later: Boolean(p.sending?.over_limit && sendRestLater) });
      setPreviewState(null);
      resetForm();
      fetchCampaigns({ quiet: true });
      loadSetup();
      setTab('list');
      if (campaign.scheduled_at) toast.success(`Scheduled for ${formatTime(campaign.scheduled_at, { withZone: true })}`);
      else setProgressView({ id: campaign.id, name: campaign.name, expected: p.audience?.will_send || 0, progress: null });
    } catch (err) {
      toast.error(friendlyError(err, 'Could not start the campaign. Please try again.'));
      // The allowance changed since the review: show the new numbers.
      if (err.code === 'DAILY_LIMIT_EXCEEDED') {
        const fresh = await campaignsApi.preview(previewState.payload).catch(() => null);
        if (fresh) setPreviewState((prev) => prev && { ...prev, data: fresh.preview });
      }
    } finally {
      setSubmitting(false);
    }
  };

  // ── live progress after launch ────────────────────────────
  useEffect(() => {
    if (!progressView?.id || progressView.progress?.done) return undefined;
    let stopped = false;
    let failures = 0;
    const poll = async () => {
      try {
        const { campaign } = await campaignsApi.progress(progressView.id);
        failures = 0;
        const progress = { ...campaign.counts, id: campaign.id, status: campaign.status, error: campaign.error, waiting_until: campaign.waiting_until, server_time: new Date(), done: !isActive(campaign) };
        if (!stopped) setProgressView((prev) => (prev && prev.id === progress.id ? { ...prev, progress, pollError: '' } : prev));
        if (progress.done) { fetchCampaigns({ quiet: true }); loadSetup(); }
      } catch {
        failures += 1;
        if (failures >= 5 && !stopped) setProgressView((prev) => prev && { ...prev, pollError: 'We lost touch with the server. Sending continues in the background; check the campaign list in a minute.' });
      }
    };
    poll();
    const timer = setInterval(poll, 2000);
    return () => { stopped = true; clearInterval(timer); };
  }, [progressView?.id, progressView?.progress?.done, fetchCampaigns, loadSetup]);

  // ── reports, cancel, edit, delete ─────────────────────────
  const handleViewReport = async (c) => {
    setReportModal(c);
    setReportFilter('all');
    setShownLogs(REPORT_PAGE);
    setRetryInfo(null);
    setCampaignLogs([]);
    setLoadingLogs(true);
    try {
      const res = await campaignsApi.report(c.id);
      setReportModal((open) => (open?.id === c.id ? withCounts(res.campaign) : open));
      setCampaignLogs(res.recipients.filter((r) => !['pending', 'processing'].includes(r.status)).map(logOf));
      setRetryInfo(res.retry || null);
    } catch (err) {
      toast.error(friendlyError(err, 'Could not load the report.'));
    } finally {
      setLoadingLogs(false);
    }
  };

  // Only the failed messages go again. Meta deletes a header file after 30 days,
  // so `file` replaces it first.
  const handleRetryFailed = async (file) => {
    const c = reportModal;
    setRetrying(true);
    try {
      const media = file ? await campaignsApi.uploadHeaderMedia({ file, format: c.header_format }) : null;
      const res = await campaignsApi.retryFailed(c.id, media?.media_id);
      toast.success(`Retrying ${formatNumber(res.queued)} message${res.queued === 1 ? '' : 's'}`);
      setReportModal(null);
      setProgressView({ id: c.id, name: c.name, expected: 0, progress: null });
      fetchCampaigns({ quiet: true });
    } catch (err) {
      toast.error(friendlyError(err, 'Could not retry the failed messages. Please try again in a few minutes.'));
    } finally {
      setRetrying(false);
    }
  };

  const handleRetry = async (c) => {
    // Messages were tried and failed: the report says why and retries only those.
    if (Number(c.failed_count) > 0) { handleViewReport(c); return; }
    try {
      await campaignsApi.retry(c.id);
      toast.success('Campaign restarted');
      setProgressView({ id: c.id, name: c.name, expected: 0, progress: null });
      fetchCampaigns({ quiet: true });
    } catch (err) {
      toast.error(friendlyError(err, 'Could not restart the campaign. Please try again in a few minutes.'));
    }
  };

  const handleCancel = async () => {
    const c = cancelModal;
    try {
      await campaignsApi.cancel(c.id);
      toast.success(isActive(c) ? 'Campaign stopped' : 'Campaign cancelled. Nothing was sent.');
    } catch (err) {
      toast.error(friendlyError(err, 'Could not cancel the campaign. Please try again.'));
    }
    setCancelModal(null);
    fetchCampaigns({ quiet: true });
  };

  const handleSaveEdit = async () => {
    const edit = editModal;
    if (!edit.name.trim()) { setEditModal({ ...edit, error: 'Give the campaign a name.' }); return; }
    if (!edit.scheduledAt || edit.scheduledAt < toLocalInput()) { setEditModal({ ...edit, error: 'Pick a time in the future.' }); return; }
    setEditModal({ ...edit, saving: true, error: '' });
    try {
      await campaignsApi.update(edit.campaign.id, { name: edit.name.trim(), scheduled_at: edit.scheduledAt });
      toast.success('Campaign updated');
      setEditModal(null);
      fetchCampaigns({ quiet: true });
    } catch (err) {
      setEditModal({ ...edit, saving: false, error: friendlyError(err, 'Could not update the campaign. Please try again.') });
    }
  };

  const handleConfirmDelete = async () => {
    setDeleting(true);
    try {
      await campaignsApi.remove(deleteModal.id);
      toast.success('Campaign deleted');
      setDeleteModal(null);
      fetchCampaigns({ quiet: true });
    } catch (err) {
      toast.error(friendlyError(err, 'Could not delete the campaign. Please try again.'));
    } finally {
      setDeleting(false);
    }
  };

  // ── derived values for the list ───────────────────────────
  const totalSent = campaigns.reduce((a, c) => a + Number(c.sent_count || 0), 0);
  const totalDelivered = campaigns.reduce((a, c) => a + Number(c.delivered_count || 0), 0);
  const totalRead = campaigns.reduce((a, c) => a + Number(c.read_count || 0), 0);
  const readRate = totalDelivered > 0 ? `${Math.round((totalRead / totalDelivered) * 100)}%` : '—';
  const upcoming = campaigns.filter((c) => c.status === 'scheduled' && c.scheduled_at).length;

  const successLogs = campaignLogs.filter((l) => !['failed', 'skipped'].includes(l.status));
  const failedLogs = campaignLogs.filter((l) => l.status === 'failed');
  const skippedLogs = campaignLogs.filter((l) => l.status === 'skipped');
  const filteredLogs = { success: successLogs, failed: failedLogs, skipped: skippedLogs }[reportFilter] || campaignLogs;

  // ── render ────────────────────────────────────────────────
  return (
    <div className="cmp-page">
      <style>{PAGE_CSS}</style>
      <div className="cmp-head" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 20 }}>
        <div>
          <h1 style={{ fontSize: 21, fontWeight: 700, color: C.text }}>Bulk Campaigns</h1>
          <p style={{ color: C.muted, fontSize: 13, marginTop: 2 }}>Send an approved WhatsApp template to many contacts at once, now or later.</p>
        </div>
        {tab === 'list' && (
          <button type="button" onClick={() => setTab('create')} style={primaryButton}><Plus size={14} /> New Campaign</button>
        )}
      </div>

      <div role="tablist" style={{ display: 'flex', background: C.card, border: `1px solid ${C.border}`, borderRadius: 9, overflow: 'hidden', marginBottom: 18, width: 'fit-content' }}>
        {[['list', 'Campaign List'], ['create', 'Create Campaign']].map(([key, label]) => (
          <button key={key} role="tab" aria-selected={tab === key} type="button" onClick={() => setTab(key)} style={{ padding: '8px 18px', fontSize: 12, fontWeight: 600, border: 'none', background: tab === key ? BRAND.fill : 'transparent', color: tab === key ? BRAND.onFill : C.muted }}>{label}</button>
        ))}
      </div>

      {tab === 'list' ? (
        <>
          <div className="mb-[18px] grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[['Campaigns', formatNumber(campaigns.length), C.accent], ['Scheduled', formatNumber(upcoming), C.blue], ['Messages sent', formatNumber(totalSent), C.green], ['Read rate', readRate, C.purple]].map(([label, value, color]) => (
              <div key={label} style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 11, padding: '14px 18px' }}>
                <p style={{ fontSize: 11, color: C.muted, marginBottom: 5 }}>{label}</p>
                <p style={{ fontSize: 20, fontWeight: 700, color }}>{value}</p>
              </div>
            ))}
          </div>

          {listError && <p role="alert" style={{ color: TONES.red.fg, background: TONES.red.bg, border: `1px solid ${TONES.red.border}`, padding: '10px 12px', borderRadius: 8, fontSize: 13, marginBottom: 12 }}>{listError}</p>}

          <div className="cmp-table" style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, overflow: 'hidden' }}>
            {loading && !campaigns.length ? (
              <TableSkeleton />
            ) : !campaigns.length ? (
              <div style={{ padding: 36, textAlign: 'center' }}>
                <Send size={28} color={C.dim} style={{ margin: '0 auto 10px' }} />
                <p style={{ color: C.text, fontWeight: 600, fontSize: 14 }}>No campaigns yet</p>
                <p style={{ color: C.muted, fontSize: 13, margin: '4px 0 14px' }}>Create your first campaign to message your contacts in bulk.</p>
                <button type="button" onClick={() => setTab('create')} style={primaryButton}><Plus size={14} /> New Campaign</button>
              </div>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ borderBottom: `1px solid ${C.border}`, background: '#f8fafc' }}>
                    {['Campaign', 'Audience', 'Sent', 'Delivered', 'Read', 'Replied', 'Status', 'When', ''].map((h) => (
                      <th key={h} style={{ padding: '10px 14px', fontSize: 11, color: C.muted, fontWeight: 600, textAlign: 'left' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {campaigns.map((c) => {
                    const st = statusOf(c);
                    const meta = STATUS_META[st] || { label: c.status, tone: 'grey' };
                    const waiting = c.status === 'scheduled' && c.scheduled_at;
                    return (
                      <tr key={c.id} style={{ borderBottom: `1px solid ${C.border}` }}>
                        <td style={{ padding: '12px 14px' }}>
                          <div style={{ fontSize: 13, fontWeight: 600, color: C.text }}>{c.name}</div>
                          <div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>{c.template_name}</div>
                        </td>
                        <td style={{ padding: '12px 14px', fontSize: 12, color: C.muted }}>{audienceText(c.audience)}</td>
                        <td style={{ padding: '12px 14px', fontSize: 13, color: C.text }}>{formatNumber(c.sent_count)}</td>
                        <td style={{ padding: '12px 14px', fontSize: 13, color: C.green }}>{formatNumber(c.delivered_count)}</td>
                        <td style={{ padding: '12px 14px', fontSize: 13, color: C.blue }}>{formatNumber(c.read_count)}</td>
                        <td style={{ padding: '12px 14px', fontSize: 13, color: C.purple }}>{formatNumber(c.replied_count)}</td>
                        <td style={{ padding: '12px 14px' }}>
                          <Pill tone={meta.tone}>
                            {st === 'running' && <span className="cmp-pulse" style={{ width: 6, height: 6, borderRadius: 999, background: TONES.amber.fg }} />}
                            {meta.label}
                          </Pill>
                          {Number(c.failed_count) > 0 && <div style={{ fontSize: 11, color: TONES.red.fg, marginTop: 3 }}>{formatNumber(c.failed_count)} failed</div>}
                        </td>
                        <td style={{ padding: '12px 14px', fontSize: 12, color: C.text, whiteSpace: 'nowrap' }}>
                          {waiting ? (
                            <><div>{formatTime(c.scheduled_at)}</div><div style={{ fontSize: 11, color: C.blue, marginTop: 2 }}>Sends automatically</div></>
                          ) : (
                            <><div>{formatTime(c.launched_at || c.scheduled_at || c.created_at)}</div><div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>{c.scheduled_at ? 'Was scheduled' : 'Sent now'}</div></>
                          )}
                        </td>
                        <td style={{ padding: '12px 14px' }}>
                          <div style={{ display: 'flex', gap: 6, alignItems: 'center', justifyContent: 'flex-end' }}>
                            {waiting ? (
                              <>
                                <button type="button" title="Change name or time" onClick={() => setEditModal({ campaign: c, name: c.name, scheduledAt: toLocalInput(c.scheduled_at), error: '' })} style={{ ...secondaryButton, padding: '6px 10px' }}><Pencil size={13} /> Edit</button>
                                <button type="button" title="Cancel this campaign" onClick={() => setCancelModal(c)} style={{ ...secondaryButton, padding: '6px 10px', color: TONES.red.fg }}><Ban size={13} /> Cancel</button>
                              </>
                            ) : (
                              <button type="button" onClick={() => (st === 'running' || st === 'starting' ? setProgressView({ id: c.id, name: c.name, expected: 0, progress: null }) : handleViewReport(c))} style={{ ...secondaryButton, padding: '6px 10px' }}>
                                <BarChart3 size={13} /> {st === 'running' || st === 'starting' ? 'Watch' : 'Report'}
                              </button>
                            )}
                            {c.status === 'failed' && (
                              <button type="button" title="Try again" onClick={() => handleRetry(c)} style={{ ...secondaryButton, padding: '6px 10px' }}><RefreshCw size={13} /> Retry</button>
                            )}
                            {c.status === 'running' && (
                              <button type="button" title="Stop this campaign" onClick={() => setCancelModal(c)} style={{ ...secondaryButton, padding: '6px 10px', color: TONES.red.fg }}><Ban size={13} /> Stop</button>
                            )}
                            {c.status !== 'running' && (
                              <button type="button" title="Delete campaign" aria-label="Delete campaign" onClick={() => setDeleteModal(c)} style={{ background: 'transparent', border: 'none', color: C.dim, padding: 6, display: 'flex' }}><Trash2 size={15} /></button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </>
      ) : (
        <form onSubmit={handleReview} className="cmp-create" noValidate>
          {/* ── Left: setup ── */}
          <Card title="Campaign setup" subtitle="Name it and choose who receives it." icon={Users}>
            <Field label="Campaign name">
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. New feature announcement" maxLength={120} style={inputStyle} />
            </Field>

            <Field label="Brand" hint="Campaigns go from the admin WhatsApp number.">
              <ValuePicker
                fullWidth
                label="Brand"
                placeholder={limit ? 'No WhatsApp number yet' : 'Loading…'}
                disabled={!limit?.connected}
                value={limit?.connected ? 'platform' : ''}
                onChange={() => {}}
                options={[{ group: '', items: limit?.connected ? [{ value: 'platform', label: brandName, hint: `WhatsApp connected${limit.display_phone_number ? ` · ${limit.display_phone_number}` : ''}` }] : [] }]}
              />
            </Field>

            <Field label="Who gets this message?" hint={setupError || (!audienceMode ? 'Choose one. Nobody is selected until you choose.' : undefined)}>
              <ValuePicker
                fullWidth
                label="Who gets this message?"
                placeholder={audience ? 'Choose who gets it' : 'Counting contacts…'}
                disabled={!audience}
                value={audienceMode}
                onChange={chooseMode}
                options={[{ group: '', items: [
                  { value: 'pick', label: 'Select contacts', hint: 'Pick people one by one', disabled: !(audience?.total > 0) },
                  { value: 'list', label: 'Upload a list', hint: 'Numbers from your Excel / CSV' },
                  { value: 'label', label: 'By label', hint: 'Everyone with a label, e.g. VIP', disabled: !labels.length },
                  { value: 'all', label: 'All contacts', hint: audience?.total ? `Everyone in WhatsApp Chat (${formatNumber(audience.total)} contacts)` : 'No contacts yet', disabled: !(audience?.total > 0) },
                ] }]}
              />
            </Field>

            {audienceMode === 'pick' && (
              <Field label="Selected contacts" action={<button type="button" onClick={() => setPickerOpen(true)} style={linkButton}><ListChecks size={13} /> {picked.length ? 'Change' : 'Select contacts'}</button>}>
                {picked.length ? (
                  <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, padding: '10px 12px', background: C.surface }}>
                    <p style={{ fontSize: 13, fontWeight: 700, color: C.text }}>{formatNumber(picked.length)} contact{picked.length === 1 ? '' : 's'} selected</p>
                    <p style={{ fontSize: 12, color: C.muted, marginTop: 3 }}>{picked.slice(0, 6).map((l) => l.name || l.phone).join(', ')}{picked.length > 6 ? ` and ${formatNumber(picked.length - 6)} more` : ''}</p>
                  </div>
                ) : (
                  <button type="button" onClick={() => setPickerOpen(true)} style={{ ...secondaryButton, width: '100%' }}><ListChecks size={14} /> Select contacts</button>
                )}
              </Field>
            )}

            {audienceMode === 'all' && <p style={{ fontSize: 12, color: TONES.amber.fg, margin: '-8px 0 16px' }}>These are real people. Everyone in WhatsApp Chat who can receive this message will get it.</p>}

            {audienceMode === 'label' && (
              <Field label="Label" hint="Labels from WhatsApp Chat, with how many contacts carry each.">
                <ValuePicker
                  fullWidth
                  searchable
                  label="Label"
                  placeholder="Select a label"
                  value={label}
                  onChange={setLabel}
                  options={[{ group: '', items: labels.map((l) => ({ value: l.name, label: l.name, hint: `${formatNumber(l.count)} contact${l.count === 1 ? '' : 's'}` })) }]}
                />
              </Field>
            )}

            {targetStatus === AUDIENCE_LIST && (
              <Field
                label="Contact list"
                action={<button type="button" onClick={downloadSample} style={linkButton}><Download size={13} /> Download sample file</button>}
                hint={<>Columns: <strong>phone</strong> (with country code, e.g. 919876543210), <strong>name</strong> (optional), <strong>whatsapp_opt_in</strong> (yes for people who agreed to offers){usesListValues ? <>, and one column per value marked “Column from my file”</> : null}. CSV or Excel, up to 10,000 rows.</>}
              >
                <div
                  className="cmp-drop"
                  role="button"
                  tabIndex={0}
                  onClick={() => fileInput.current?.click()}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.current?.click(); } }}
                  onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={(e) => { e.preventDefault(); setDragOver(false); pickFile(e.dataTransfer.files?.[0]); }}
                  style={{ border: `1.5px dashed ${dragOver ? C.accent : listCheck?.summary?.ready ? C.green : C.border}`, background: dragOver ? C.accentDim : C.surface, borderRadius: 10, padding: '22px 16px', textAlign: 'center', cursor: 'pointer', transition: 'all .15s' }}
                >
                  <input ref={fileInput} type="file" accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ''; }} style={{ display: 'none' }} />
                  {listFile ? <FileSpreadsheet size={26} color={C.green} style={{ margin: '0 auto 8px' }} /> : <Upload size={26} color={C.muted} style={{ margin: '0 auto 8px' }} />}
                  <p style={{ fontSize: 13, color: C.text, fontWeight: 600 }}>{listFile ? listFile.name : 'Drag your file here, or click to choose'}</p>
                  <p style={{ fontSize: 11, color: C.muted, marginTop: 3 }}>{listFile ? 'Click to choose a different file' : '.csv or .xlsx'}</p>
                </div>
                {checkingList && <p style={{ fontSize: 12, color: C.muted, marginTop: 8, display: 'flex', alignItems: 'center', gap: 6 }}><RefreshCw size={13} className="cmp-spin" /> Checking every row…</p>}
                {listCheck && <ListSummary check={listCheck} />}
              </Field>
            )}
          </Card>

          {/* ── Right: message & schedule ── */}
          <Card
            title="Message & schedule"
            subtitle="Pick an approved template and when to send."
            icon={Send}
          >
            <Field
              label="Approved template"
              action={(
                <button type="button" onClick={syncTemplates} disabled={syncingTemplates} style={{ ...linkButton, opacity: syncingTemplates ? 0.6 : 1 }}>
                  <RefreshCw size={13} className={syncingTemplates ? 'cmp-spin' : undefined} /> {syncingTemplates ? 'Syncing…' : 'Sync from Meta'}
                </button>
              )}
            >
              <ValuePicker
                fullWidth
                searchable
                label="Approved template"
                placeholder={campaignTemplates.length ? 'Select a template' : 'No approved templates'}
                disabled={!campaignTemplates.length}
                value={templateId}
                onChange={pickTemplate}
                options={['MARKETING', 'UTILITY', 'OTHER'].map((cat) => ({
                  group: { MARKETING: 'Marketing (offers, needs opt-in)', UTILITY: 'Utility (orders, updates)', OTHER: 'Other' }[cat],
                  items: campaignTemplates
                    .filter((t) => { const c = String(t.category || 'UTILITY').toUpperCase(); return cat === 'OTHER' ? !['MARKETING', 'UTILITY'].includes(c) : c === cat; })
                    .map((t) => {
                      const header = headerFormatOf(t);
                      const bits = [MEDIA_HEADERS.includes(header) ? `${header.charAt(0)}${header.slice(1).toLowerCase()} header` : null, t.language || null].filter(Boolean);
                      return { value: templateKey(t), label: t.name, hint: bits.join(' · ') };
                    }),
                }))}
              />
              {!campaignTemplates.length && (
                <p style={{ color: C.muted, fontSize: 12, marginTop: 6 }}>
                  {syncingTemplates ? 'Syncing templates from Meta…' : 'No approved templates yet. Create one in Templates, or click Sync from Meta.'}
                </p>
              )}
            </Field>

            {selectedTemplate && (
              <div style={{ marginBottom: 16 }}>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
                  {isMarketing(selectedTemplate) ? <Pill tone="amber"><ShieldCheck size={12} /> Marketing · opt-in needed</Pill> : <Pill tone="blue">{String(selectedTemplate.category || 'Utility').toLowerCase()}</Pill>}
                  {selectedTemplate.language && <Pill>{selectedTemplate.language}</Pill>}
                </div>
                {isMarketing(selectedTemplate) && (
                  <p style={{ fontSize: 12, color: TONES.amber.fg, background: TONES.amber.bg, border: `1px solid ${TONES.amber.border}`, padding: '8px 10px', borderRadius: 8, marginBottom: 10, lineHeight: 1.5 }}>
                    Marketing messages go only to contacts who agreed to receive offers on WhatsApp. Everyone else is skipped automatically, and you are not charged for them.
                  </p>
                )}
                <TemplatePreview template={selectedTemplate} values={values} campaignName={name} brandName={brandName} media={headerMedia} />
              </div>
            )}

            {selectedTemplate && needsHeaderMedia && (
              <Field
                label={`Header ${headerFormat.toLowerCase()}`}
                hint={headerFormat === 'IMAGE' ? 'JPG or PNG, up to 5 MB. Everyone in this campaign gets this image.' : headerFormat === 'VIDEO' ? 'MP4, up to 16 MB.' : 'PDF, up to 100 MB.'}
              >
                <input
                  ref={headerInput}
                  type="file"
                  accept={HEADER_ACCEPT[headerFormat]}
                  onChange={(e) => { pickHeaderFile(e.target.files?.[0]); e.target.value = ''; }}
                  style={{ display: 'none' }}
                />
                <button type="button" onClick={() => headerInput.current?.click()} disabled={headerMedia?.uploading} style={{ ...secondaryButton, width: '100%' }}>
                  {headerMedia?.uploading ? <RefreshCw size={14} className="cmp-spin" /> : <Upload size={14} />}
                  {headerMedia?.uploading ? 'Uploading…' : headerMedia?.name ? `${headerMedia.name} · change` : `Choose ${headerFormat.toLowerCase()}`}
                </button>
                {headerMedia?.mediaId && <p style={{ fontSize: 12, color: TONES.green.fg, marginTop: 6 }}>Ready to send.</p>}
                {headerMedia?.error && <p role="alert" style={{ fontSize: 12, color: TONES.red.fg, marginTop: 6 }}>{headerMedia.error}</p>}
              </Field>
            )}

            {['header', 'body', 'buttons'].map((section) => {
              const sectionSlots = slots.filter((slot) => slot.section === section);
              if (!sectionSlots.length) return null;
              return (
                <div key={section} style={{ background: '#f8fafc', border: `1px solid ${C.border}`, borderRadius: 10, padding: 12, marginBottom: 16 }}>
                  <p style={{ fontSize: 12, color: C.text, fontWeight: 700 }}>{{ header: 'Header values', body: 'Message values', buttons: 'Button values' }[section]}</p>
                  <p style={{ fontSize: 11, color: C.muted, margin: '2px 0 10px' }}>{section === 'buttons' ? 'Type what each button needs.' : <>Your message has blanks like {'{{1}}'}. Choose what goes in each blank. Upload a list to use your own Excel columns.</>}</p>
                  {sectionSlots.map((slot) => {
                    const mapping = valueOf(values, slot);
                    const update = (next) => setValues((current) => withValue(current, slot, { ...mapping, ...next }));
                    return (
                      <div key={slot.key} style={{ display: 'grid', gridTemplateColumns: 'minmax(70px, .6fr) minmax(0, 1.2fr) minmax(0, 1.4fr)', gap: 8, alignItems: 'center', marginBottom: 8 }}>
                        <span style={{ color: C.accent, fontSize: 12, fontWeight: 700, overflowWrap: 'anywhere' }}>{slot.title}</span>
                        <ValuePicker
                          label={`What goes in ${slot.title}`}
                          value={mapping.source === 'list' && mapping.column ? `col:${mapping.column}` : mapping.source}
                          onChange={(choice) => {
                            if (choice.startsWith('col:')) update({ source: 'list', column: choice.slice(4), value: '' });
                            else update({ source: choice, column: undefined, value: choice === 'custom' ? mapping.value : '' });
                          }}
                          options={[
                            ...SOURCE_GROUPS.map(([group, sources]) => ({
                              group,
                              items: sources.map((value) => ({ value, label: SOURCE_LABELS[value], hint: value === 'custom' ? 'Same text for everyone, e.g. Diwali Offer' : SOURCE_HINTS[value] })),
                            })),
                            ...(slot.column ? [{
                              group: 'Columns in your file',
                              items: [
                                ...(isList ? fileColumns.map((column) => ({ value: `col:${column}`, label: column, hint: 'Each person gets their own value from this column' })) : []),
                                ...(mapping.source === 'list' && mapping.column && !(isList && fileColumns.includes(mapping.column)) ? [{ value: `col:${mapping.column}`, label: `${mapping.column} (not in this file)` }] : []),
                                ...((mapping.source === 'list' && !mapping.column) || (isList && !fileColumns.length)
                                  ? [{ value: 'list', label: `Column "${slot.column}"`, hint: 'From the sample file', disabled: !isList }] : []),
                              ],
                              note: !isList ? 'Choose "Upload a list" above to use your Excel columns here.' : (!fileColumns.length ? 'Upload your file above; its columns show here.' : ''),
                            }] : []),
                          ]}
                        />
                        {mapping.source === 'custom' ? (
                          <input aria-label={`Text for ${slot.title}`} value={mapping.value || ''} maxLength={1024} onChange={(e) => update({ value: e.target.value })} placeholder={slot.sample || 'Type the text'} style={{ ...inputStyle, padding: '7px 8px', fontSize: 12, borderColor: mapping.value?.trim() ? C.border : '#fca5a5' }} />
                        ) : (
                          <span style={{ color: C.muted, fontSize: 11 }}>{mapping.source === 'list' ? `Each person gets the value from the “${mapping.column || slot.column}” column` : SOURCE_HINTS[mapping.source] || 'Filled for each contact'}</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })}

            <Field label="When to send" hint={sendType === 'later' ? 'India time (IST). It sends automatically; you can edit or cancel it until then.' : undefined}>
              <div style={{ display: 'flex', background: C.surface, border: `1px solid ${C.border}`, borderRadius: 8, overflow: 'hidden', maxWidth: 360 }}>
                {[['now', 'Send now', Send], ['later', 'Schedule later', Clock]].map(([key, label, Icon]) => (
                  <button key={key} type="button" aria-pressed={sendType === key} onClick={() => { setSendType(key); if (key === 'later' && !scheduledAt) setScheduledAt(toLocalInput(Date.now() + 3600000)); }} style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '9px 12px', fontSize: 12, fontWeight: 600, border: 'none', background: sendType === key ? BRAND.fill : 'transparent', color: sendType === key ? BRAND.onFill : C.muted }}>
                    <Icon size={14} /> {label}
                  </button>
                ))}
              </div>
              {sendType === 'later' && (
                <input type="datetime-local" aria-label="Send date and time" value={scheduledAt} min={toLocalInput()} onChange={(e) => setScheduledAt(e.target.value)} style={{ ...inputStyle, marginTop: 10, maxWidth: 360 }} />
              )}
            </Field>
          </Card>

          {/* ── Summary ── */}
          <Card style={{ gridColumn: '1 / -1' }}>
            <div className="cmp-summary" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.3fr) minmax(0, 1fr)', gap: 20, alignItems: 'center' }}>
              <div style={{ minWidth: 0 }}>
                <h3 style={{ fontSize: 14, fontWeight: 700, color: C.text, marginBottom: 10 }}>Summary</h3>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
                  <SummaryItem label="Audience" value={estimate == null ? '—' : `${formatNumber(estimate)} contact${estimate === 1 ? '' : 's'}`} note={targetStatus === AUDIENCE_LIST ? 'from your list' : (selectedTemplate && isMarketing(selectedTemplate) ? 'opted-in only receive it' : undefined)} />
                  <SummaryItem label="Template" value={selectedTemplate?.name || '—'} />
                  <SummaryItem label="Sends" value={sendType === 'now' ? 'Right away' : scheduledAt ? `${formatLocalInput(scheduledAt)} IST` : 'Pick a time'} />
                </div>
              </div>
              <LimitCard limit={limit} estimate={estimate} sendNow={sendType === 'now'} />
            </div>
            {overToday && (
              <p style={{ marginTop: 14, fontSize: 12, color: TONES.amber.fg, background: TONES.amber.bg, border: `1px solid ${TONES.amber.border}`, padding: '9px 11px', borderRadius: 8, display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>This audience is larger than what your number can still send today ({formatNumber(limitLeft)}). You can send the first {formatNumber(limitLeft)} now and the rest tomorrow, schedule it for another day, or pick a smaller audience.</span>
              </p>
            )}
            {formError && <p role="alert" style={{ marginTop: 14, fontSize: 13, color: TONES.red.fg, background: TONES.red.bg, border: `1px solid ${TONES.red.border}`, padding: '9px 11px', borderRadius: 8 }}>{formError}</p>}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 16, flexWrap: 'wrap' }}>
              <button type="button" onClick={() => { resetForm(); setTab('list'); }} style={secondaryButton}>Cancel</button>
              <button type="button" onClick={openTest} style={secondaryButton}><Send size={14} /> Send a test</button>
              <button type="submit" disabled={submitting || checkingList} style={{ ...primaryButton, opacity: submitting || checkingList ? 0.7 : 1, minWidth: 200 }}>
                {submitting ? <><RefreshCw size={14} className="cmp-spin" /> Preparing…</> : <>{sendType === 'now' ? <Send size={14} /> : <Clock size={14} />} Review before {sendType === 'now' ? 'sending' : 'scheduling'}</>}
              </button>
            </div>
          </Card>
        </form>
      )}

      {/* ── Review before sending ── */}
      {pickerOpen && (
        <ContactPicker
          labels={labels}
          marketing={!selectedTemplate || isMarketing(selectedTemplate)}
          initial={picked}
          onClose={() => setPickerOpen(false)}
          onDone={(contacts) => { setPicked(contacts); setPickerOpen(false); }}
        />
      )}

      {testOpen && (
        <TestSendModal
          message={{ name: name.trim(), ...messagePayload() }}
          ownPhone={setup?.own_phone}
          ui={{ Modal, ModalHeader, Field, TONES, inputStyle, primaryButton, secondaryButton }}
          onClose={() => { setTestOpen(false); loadSetup(); }}
        />
      )}

      {previewState && (() => {
        const p = previewState.data;
        const left = p.audience?.left_out || {};
        const skipped = (left.no_consent || 0) + (left.opted_out || 0) + (left.invalid_phone || 0);
        const daysNeeded = p.sending?.daily_limit ? 1 + Math.ceil((p.sending.overflow || 0) / p.sending.daily_limit) : 1;
        const needsAgreement = p.can_send && p.sending?.over_limit;
        const canConfirm = p.can_send && (!needsAgreement || sendRestLater) && !submitting;
        return (
          <Modal label="Review before sending">
            <ModalHeader title="Review before sending" subtitle="Nothing has been sent yet." onClose={() => setPreviewState(null)} />
            <div style={{ padding: 20, overflowY: 'auto' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
                <Stat big label="Will receive it" value={formatNumber(p.audience?.will_send)} tone="green" />
                <Stat big label="In this audience" value={formatNumber(p.audience?.total)} tone="grey" />
              </div>
              {skipped > 0 && (
                <p style={{ fontSize: 12, color: C.muted, marginBottom: 12, lineHeight: 1.6 }}>
                  Skipped: {left.no_consent > 0 && <>{formatNumber(left.no_consent)} have not agreed to marketing messages{(left.opted_out || left.invalid_phone) ? ', ' : ''}</>}
                  {left.opted_out > 0 && <>{formatNumber(left.opted_out)} asked you to stop{left.invalid_phone ? ', ' : ''}</>}
                  {left.invalid_phone > 0 && <>{formatNumber(left.invalid_phone)} have no valid number</>}.
                </p>
              )}
              {p.template && (
                <p style={{ fontSize: 12, color: C.text, marginBottom: 8, display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                  Template <strong>{p.template.name}</strong> {isMarketing(p.template) ? <Pill tone="amber">Marketing</Pill> : <Pill tone="blue">{String(p.template.category || 'utility').toLowerCase()}</Pill>}
                </p>
              )}
              {p.sample?.map((example, index) => (
                <div key={index} style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 10, padding: 10, marginBottom: 8 }}>
                  <div style={{ fontSize: 11, color: C.muted, marginBottom: 4 }}>Example to {example.name || 'a contact'} ({example.phone})</div>
                  <div style={{ fontSize: 13, color: C.text, lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{example.message}</div>
                </div>
              ))}
              <p style={{ fontSize: 12, color: C.muted, margin: '10px 0' }}>
                {p.schedule?.immediate ? 'Starts as soon as you confirm.' : `Sends automatically on ${p.schedule?.local || formatTime(p.schedule?.at)} ($IST).`}
              </p>
              {p.sending && (
                <p style={{ fontSize: 12, color: C.muted, marginBottom: 10 }}>
                  Daily limit: {formatNumber(p.sending.used_today)} of {formatNumber(p.sending.daily_limit)} messages used today.
                </p>
              )}
              {p.warnings?.map((w) => <p key={w} style={{ fontSize: 12, color: TONES.amber.fg, marginBottom: 6 }}>{w}</p>)}
              {p.blockers?.map((b) => <p key={b} role="alert" style={{ fontSize: 13, color: TONES.red.fg, background: TONES.red.bg, border: `1px solid ${TONES.red.border}`, padding: '8px 10px', borderRadius: 8, marginBottom: 6 }}>{b}</p>)}
              {needsAgreement && (
                <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 13, color: C.text, background: TONES.amber.bg, border: `1px solid ${TONES.amber.border}`, padding: '10px 12px', borderRadius: 8, marginTop: 8, cursor: 'pointer' }}>
                  <input type="checkbox" checked={sendRestLater} onChange={(e) => setSendRestLater(e.target.checked)} style={{ marginTop: 2 }} />
                  <span>
                    Send the first {formatNumber(p.sending.available_on_send_day)} {p.schedule?.immediate ? 'today' : 'on that day'} and the remaining {formatNumber(p.sending.overflow)} automatically {daysNeeded > 2 ? `over the next ${daysNeeded - 1} days` : 'the next day'}.
                    <span style={{ display: 'block', fontSize: 11, color: C.muted, marginTop: 2 }}>Without this, the campaign cannot start: it is larger than your number's daily limit.</span>
                  </span>
                </label>
              )}
            </div>
            <div style={{ padding: '14px 20px', borderTop: `1px solid ${C.border}`, display: 'flex', gap: 10 }}>
              <button type="button" onClick={() => setPreviewState(null)} style={{ ...secondaryButton, flex: 1 }}>Go back and edit</button>
              <button type="button" onClick={handleConfirmSend} disabled={!canConfirm} style={{ ...primaryButton, flex: 1, background: canConfirm ? C.green : '#cbd5e1', cursor: canConfirm ? 'pointer' : 'not-allowed' }}>
                {submitting ? 'Starting…' : p.schedule?.immediate ? 'Confirm and send' : 'Confirm and schedule'}
              </button>
            </div>
          </Modal>
        );
      })()}

      {/* ── Live sending progress ── */}
      {progressView && (
        <ProgressModal
          view={progressView}
         
          onClose={() => { setProgressView(null); setTab('list'); fetchCampaigns({ quiet: true }); }}
          onReport={() => {
            const c = campaigns.find((x) => x.id === progressView.id) || { id: progressView.id, name: progressView.name, status: progressView.progress?.status, audience: {} };
            setProgressView(null);
            setTab('list');
            handleViewReport(c);
          }}
        />
      )}

      {/* ── Report ── */}
      {reportModal && (
        <Modal label="Campaign report" maxWidth={720}>
          <ModalHeader title={reportModal.name} subtitle={`${reportModal.template_name || 'Template'} · ${audienceText(reportModal.audience)}`} onClose={() => setReportModal(null)} extra={<Pill tone={(STATUS_META[statusOf(reportModal)] || {}).tone || 'grey'}>{(STATUS_META[statusOf(reportModal)] || {}).label || reportModal.status}</Pill>} />
          <div style={{ padding: 20, overflowY: 'auto', flex: 1 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: 10, marginBottom: 16 }}>
              <Stat label="Sent" value={formatNumber(reportModal.sent_count)} tone="blue" />
              <Stat label="Delivered" value={formatNumber(reportModal.delivered_count)} tone="green" />
              <Stat label="Read" value={formatNumber(reportModal.read_count)} tone="purple" />
              <Stat label="Replied" value={formatNumber(reportModal.replied_count)} tone="purple" />
              <Stat label="Failed" value={formatNumber(reportModal.failed_count)} tone="red" />
              <Stat label="Skipped" value={formatNumber(reportModal.skipped_count)} tone="grey" />
            </div>
            <p style={{ fontSize: 12, color: C.muted, marginBottom: 12 }}>
              {reportModal.scheduled_at ? `Scheduled for ${formatTime(reportModal.scheduled_at, { withZone: true })}` : `Sent on ${formatTime(reportModal.launched_at || reportModal.created_at, { withZone: true })}`}
            </p>
            {reportModal.error && <p style={{ fontSize: 12, color: TONES.amber.fg, background: TONES.amber.bg, border: `1px solid ${TONES.amber.border}`, padding: '9px 11px', borderRadius: 8, marginBottom: 12 }}>{reportModal.error}</p>}
            {campaignLogs.length > 0 && (
              <div style={{ display: 'flex', background: C.surface, border: `1px solid ${C.border}`, borderRadius: 8, overflow: 'hidden', width: 'fit-content', marginBottom: 12, flexWrap: 'wrap' }}>
                {[['all', `All (${campaignLogs.length})`], ['success', `Sent (${successLogs.length})`], ['failed', `Failed (${failedLogs.length})`], ['skipped', `Skipped (${skippedLogs.length})`]].map(([key, label]) => (
                  <button key={key} type="button" onClick={() => { setReportFilter(key); setShownLogs(REPORT_PAGE); }} style={{ padding: '6px 12px', fontSize: 12, fontWeight: 600, border: 'none', background: reportFilter === key ? BRAND.fill : 'transparent', color: reportFilter === key ? BRAND.onFill : C.muted }}>{label}</button>
                ))}
              </div>
            )}
            {loadingLogs ? (
              <Loader size="section" />
            ) : !campaignLogs.length ? (
              <p style={{ color: C.muted, fontSize: 13 }}>
                {reportModal.status === 'failed' ? 'This campaign could not start. Check that the template is still approved and that your audience has contacts, then try again.'
                  : reportModal.status === 'cancelled' ? 'This campaign was cancelled before it started. Nothing was sent.'
                    : 'No messages have been sent yet.'}
              </p>
            ) : !filteredLogs.length ? (
              <p style={{ color: C.muted, fontSize: 13 }}>Nobody in this group.</p>
            ) : (
              <div className="cmp-table" style={{ border: `1px solid ${C.border}`, borderRadius: 8, overflow: 'hidden' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead style={{ background: '#f8fafc' }}>
                    <tr>{['Name', 'Phone', 'Status', 'Time'].map((h) => <th key={h} style={{ padding: '9px 12px', textAlign: 'left', fontSize: 11, color: C.muted, fontWeight: 600, borderBottom: `1px solid ${C.border}` }}>{h}</th>)}</tr>
                  </thead>
                  <tbody>
                    {filteredLogs.slice(0, shownLogs).map((log) => {
                      const tone = log.status === 'failed' ? 'red' : log.status === 'skipped' ? 'grey' : log.status === 'read' || log.status === 'replied' ? 'purple' : log.status === 'delivered' ? 'green' : 'blue';
                      return (
                        <tr key={log.id} style={{ borderBottom: `1px solid ${C.border}` }}>
                          <td style={{ padding: '9px 12px', fontSize: 13, color: C.text }}>{log.name || 'Unknown'}</td>
                          <td style={{ padding: '9px 12px', fontSize: 12, color: C.muted }}>{log.phone ? `+${String(log.phone).replace(/^\+/, '')}` : '—'}</td>
                          <td style={{ padding: '9px 12px' }}>
                            <Pill tone={tone} style={{ textTransform: 'capitalize' }}>{log.status}</Pill>
                            {log.status === 'failed'
                              ? <FailureNote log={log} />
                              : log.error_message && <div style={{ color: C.muted, fontSize: 11, marginTop: 4 }}>{log.error_message}</div>}
                          </td>
                          <td style={{ padding: '9px 12px', fontSize: 12, color: C.muted, whiteSpace: 'nowrap' }}>{log.sent_at ? formatTime(log.sent_at) : '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {filteredLogs.length > shownLogs && <button type="button" onClick={() => setShownLogs((n) => n + REPORT_PAGE)} style={{ ...linkButton, width: '100%', justifyContent: 'center', padding: 12 }}>Show more ({formatNumber(filteredLogs.length - shownLogs)})</button>}
              </div>
            )}
          </div>
          <div style={{ padding: '12px 20px', borderTop: `1px solid ${C.border}`, display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            {retryInfo?.waiting > 0 && (
              <span style={{ fontSize: 12, color: C.muted }}>{formatNumber(retryInfo.waiting)} more: can retry after {formatTime(retryInfo.retry_at)}</span>
            )}
            {retryInfo?.ready > 0 && retryInfo.needs_header_media && (
              <>
                <span style={{ fontSize: 12, color: TONES.amber.fg }}>The header {String(reportModal.header_format).toLowerCase()} is older than 30 days. Choose it again to retry.</span>
                <input
                  ref={retryMediaInput}
                  type="file"
                  accept={HEADER_ACCEPT[reportModal.header_format]}
                  onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) handleRetryFailed(file); }}
                  style={{ display: 'none' }}
                />
              </>
            )}
            <button type="button" onClick={() => setReportModal(null)} style={secondaryButton}>Close</button>
            {retryInfo?.ready > 0 && (
              <button type="button" disabled={retrying} onClick={() => (retryInfo.needs_header_media ? retryMediaInput.current?.click() : handleRetryFailed())} style={{ ...primaryButton, opacity: retrying ? 0.7 : 1 }}>
                <RefreshCw size={14} className={retrying ? 'cmp-spin' : undefined} /> {retrying ? 'Retrying…' : `Retry failed (${formatNumber(retryInfo.ready)})`}
              </button>
            )}
          </div>
        </Modal>
      )}

      {/* ── Edit a scheduled campaign ── */}
      {editModal && (
        <Modal label="Edit scheduled campaign" maxWidth={440}>
          <ModalHeader title="Edit scheduled campaign" subtitle="You can change it until it starts." onClose={() => setEditModal(null)} />
          <div style={{ padding: 20 }}>
            <Field label="Campaign name"><input value={editModal.name} onChange={(e) => setEditModal({ ...editModal, name: e.target.value })} style={inputStyle} maxLength={120} /></Field>
            <Field label="Send on" hint="Time zone: India (IST)">
              <input type="datetime-local" value={editModal.scheduledAt} min={toLocalInput()} onChange={(e) => setEditModal({ ...editModal, scheduledAt: e.target.value })} style={inputStyle} />
            </Field>
            {editModal.error && <p role="alert" style={{ color: TONES.red.fg, fontSize: 13 }}>{editModal.error}</p>}
          </div>
          <div style={{ padding: '12px 20px', borderTop: `1px solid ${C.border}`, display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
            <button type="button" onClick={() => setEditModal(null)} style={secondaryButton}>Close</button>
            <button type="button" onClick={handleSaveEdit} disabled={editModal.saving} style={primaryButton}>{editModal.saving ? 'Saving…' : 'Save changes'}</button>
          </div>
        </Modal>
      )}

      {/* ── Cancel a scheduled campaign ── */}
      {cancelModal && (
        <Modal label="Cancel campaign" maxWidth={420}>
          <ModalHeader title={isActive(cancelModal) ? 'Stop this campaign?' : 'Cancel this campaign?'} onClose={() => setCancelModal(null)} />
          <div style={{ padding: 20, fontSize: 13, color: C.text, lineHeight: 1.6 }}>
            {isActive(cancelModal)
              ? <>Messages of <strong>{cancelModal.name}</strong> already sent stay sent. Everyone still waiting will not get it.</>
              : <><strong>{cancelModal.name}</strong> was going to send on {formatTime(cancelModal.scheduled_at, { withZone: true })}. If you cancel it, nothing will be sent. You can still see it in the list.</>}
          </div>
          <div style={{ padding: '12px 20px', borderTop: `1px solid ${C.border}`, display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
            <button type="button" onClick={() => setCancelModal(null)} style={secondaryButton}>Keep it</button>
            <button type="button" onClick={handleCancel} style={{ ...primaryButton, background: TONES.red.fg }}><Ban size={14} /> {isActive(cancelModal) ? 'Stop campaign' : 'Cancel campaign'}</button>
          </div>
        </Modal>
      )}

      {/* ── Delete ── */}
      {deleteModal && (
        <Modal label="Delete campaign" maxWidth={420}>
          <ModalHeader title="Delete this campaign?" onClose={() => setDeleteModal(null)} />
          <div style={{ padding: 20, fontSize: 13, color: C.text, lineHeight: 1.6 }}>
            <strong>{deleteModal.name}</strong> and its delivery report will be deleted. Messages already sent stay in WhatsApp Chat. This cannot be undone.
          </div>
          <div style={{ padding: '12px 20px', borderTop: `1px solid ${C.border}`, display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
            <button type="button" onClick={() => setDeleteModal(null)} style={secondaryButton}>Keep it</button>
            <button type="button" onClick={handleConfirmDelete} disabled={deleting} style={{ ...primaryButton, background: TONES.red.fg, opacity: deleting ? 0.7 : 1 }}><Trash2 size={14} /> {deleting ? 'Deleting…' : 'Delete'}</button>
          </div>
        </Modal>
      )}
    </div>
  );
};

// ── pieces of the create form ───────────────────────────────

const SummaryItem = ({ label, value, note }) => (
  <div style={{ background: '#f8fafc', border: `1px solid ${C.border}`, borderRadius: 10, padding: '10px 12px', minWidth: 0 }}>
    <div style={{ fontSize: 11, color: C.muted }}>{label}</div>
    <div style={{ fontSize: 13, color: C.text, fontWeight: 700, marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={String(value)}>{value}</div>
    {note && <div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>{note}</div>}
  </div>
);

const LimitCard = ({ limit, estimate, sendNow }) => {
  if (!limit) return <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: C.muted }}><Spinner aria-hidden="true" /> Loading your daily limit…</div>;
  if (limit.error) return <div style={{ fontSize: 12, color: C.muted }}>{limit.error}</div>;
  if (!limit.connected) return <div style={{ fontSize: 12, color: TONES.amber.fg }}>Pick the admin WhatsApp number in WhatsApp Numbers to send campaigns.</div>;
  const used = Number(limit.used_today || 0);
  const cap = Number(limit.daily_limit || 0);
  const pct = cap > 0 ? used / cap : 0;
  const tone = pct >= 0.9 ? 'red' : pct >= 0.7 ? 'amber' : 'green';
  const planned = sendNow && estimate ? Math.min(estimate, Math.max(0, cap - used)) : 0;
  return (
    <div style={{ background: '#f8fafc', border: `1px solid ${C.border}`, borderRadius: 10, padding: 12, minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: C.text }}><Gauge size={14} color={TONES[tone].fg} /> Daily sending limit</span>
        {limit.quality_rating && limit.quality_rating !== 'UNKNOWN' && (
          <Pill tone={['GREEN', 'HIGH'].includes(limit.quality_rating) ? 'green' : ['YELLOW', 'MEDIUM'].includes(limit.quality_rating) ? 'amber' : 'red'}>Quality: {({ GREEN: 'High', HIGH: 'High', YELLOW: 'Medium', MEDIUM: 'Medium', RED: 'Low', LOW: 'Low' })[limit.quality_rating] || limit.quality_rating}</Pill>
        )}
      </div>
      <p style={{ fontSize: 14, color: C.text, marginBottom: 8 }}>Today: <strong>{formatNumber(used)}</strong> of <strong>{formatNumber(cap)}</strong> messages used</p>
      <Bar total={cap} parts={[[used, TONES[tone].fg], [planned, '#93c5fd']]} />
      <p style={{ fontSize: 11, color: C.muted, marginTop: 7, lineHeight: 1.5 }}>
        {formatNumber(Math.max(0, cap - used))} left today{planned ? `, this campaign uses ${formatNumber(planned)}` : ''}. Resets daily at 5:30 AM IST.
        {limit.messaging_limit && <> Meta lets this number message {TIER_TEXT[limit.messaging_limit] || limit.messaging_limit}.</>}
      </p>
      {limit.marketing_paused && <p style={{ fontSize: 12, color: TONES.red.fg, marginTop: 6 }}>Marketing is paused on this number until Meta rates it healthy again.</p>}
    </div>
  );
};

const ListSummary = ({ check }) => {
  const s = check.summary;
  if (check.error && !s) {
    return <p role="alert" style={{ marginTop: 10, fontSize: 12, color: TONES.red.fg, background: TONES.red.bg, border: `1px solid ${TONES.red.border}`, padding: '9px 11px', borderRadius: 8, display: 'flex', gap: 6 }}><AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 1 }} /> {check.error}</p>;
  }
  const ok = s.ready > 0;
  return (
    <div style={{ marginTop: 10, border: `1px solid ${ok ? '#bbf7d0' : TONES.red.border}`, background: ok ? '#f0fdf4' : TONES.red.bg, borderRadius: 8, padding: '10px 12px' }}>
      <p style={{ fontSize: 13, color: ok ? TONES.green.fg : TONES.red.fg, fontWeight: 700, display: 'flex', gap: 6, alignItems: 'center' }}>
        {ok ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
        {formatNumber(s.ready)} contact{s.ready === 1 ? '' : 's'} ready{s.skipped_count ? `, ${formatNumber(s.skipped_count)} row${s.skipped_count === 1 ? '' : 's'} skipped` : ''}
      </p>
      {check.error && <p style={{ fontSize: 12, color: TONES.red.fg, marginTop: 4 }}>{check.error}</p>}
      {s.skipped_count > 0 && (
        <ul style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: 12, color: C.text, lineHeight: 1.6, maxHeight: 120, overflowY: 'auto' }}>
          {s.skipped.map((item) => <li key={item.row}>Row {item.row}: {item.reason}</li>)}
          {s.skipped_count > s.skipped.length && <li style={{ color: C.muted }}>…and {formatNumber(s.skipped_count - s.skipped.length)} more</li>}
        </ul>
      )}
      {s.added_country_code > 0 && <p style={{ fontSize: 11, color: C.muted, marginTop: 6, display: 'flex', gap: 4 }}><Info size={12} style={{ flexShrink: 0, marginTop: 2 }} /> {formatNumber(s.added_country_code)} number{s.added_country_code === 1 ? '' : 's'} had no country code; we added +91 (India).</p>}
      {ok && !s.has_opt_in_column && <p style={{ fontSize: 11, color: TONES.amber.fg, marginTop: 6 }}>Your file has no whatsapp_opt_in column. For marketing templates, only contacts who already agreed to offers will receive it.</p>}
      {ok && s.has_opt_in_column && <p style={{ fontSize: 11, color: C.muted, marginTop: 6 }}>{formatNumber(s.opted_in)} marked as agreed to receive offers.</p>}
    </div>
  );
};

/** The chosen header file as the customer sees it; a grey box until one is chosen. */
const HeaderPreview = ({ format, media }) => {
  const box = { display: 'block', width: '100%', maxHeight: 260, borderRadius: 8, marginBottom: 8 };
  if (media?.url && format === 'IMAGE') return <img src={media.url} alt="Header" style={{ ...box, objectFit: 'cover' }} />;
  if (media?.url && format === 'VIDEO') return <video src={media.url} controls muted style={box} />;
  return <div style={{ background: '#e2e8f0', borderRadius: 8, padding: 16, textAlign: 'center', fontSize: 11, color: C.muted, marginBottom: 8, overflowWrap: 'anywhere' }}>{(!media?.error && media?.name) || `${format.toLowerCase()} header`}</div>;
};

const TemplatePreview = ({ template, values, campaignName, brandName, media }) => {
  const context = { campaignName, brandName };
  const headerFormat = headerFormatOf(template);
  const buttons = Array.isArray(template.buttons) ? template.buttons.filter((b) => b?.text) : [];
  return (
    <div style={{ background: '#efeae2', borderRadius: 12, padding: 14 }}>
      <div style={{ background: '#fff', borderRadius: '4px 12px 12px 12px', padding: '10px 12px', maxWidth: 360, boxShadow: '0 1px 1px rgba(0,0,0,.08)' }}>
        {MEDIA_HEADERS.includes(headerFormat) && (
          <HeaderPreview format={headerFormat} media={media} />
        )}
        {headerFormat === 'TEXT' && <p style={{ fontSize: 13, fontWeight: 700, color: '#111b21', marginBottom: 4 }}>{renderPreview(template.header_text, 'header', values, context)}</p>}
        <p style={{ fontSize: 13, color: '#111b21', lineHeight: 1.55, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{renderPreview(template.body, 'body', values, context)}</p>
        {template.footer && <p style={{ fontSize: 11, color: '#667781', marginTop: 6 }}>{template.footer}</p>}
        {buttons.length > 0 && (
          <div style={{ borderTop: '1px solid #e9edef', marginTop: 8, paddingTop: 6, display: 'grid', gap: 4 }}>
            {buttons.map((b, i) => <span key={i} style={{ textAlign: 'center', color: '#0a7cff', fontSize: 13 }}>{b.text}</span>)}
          </div>
        )}
      </div>
    </div>
  );
};

/** A failed message in the report: the reason, then what to do (or when). */
const FailureNote = ({ log }) => {
  const { reason, action } = failureAdvice(log);
  return (
    <div style={{ color: C.muted, fontSize: 11, marginTop: 4, lineHeight: 1.5 }}>
      {reason}
      <div style={{ color: C.text, fontWeight: 600 }}>{log.retry_after ? `Can retry after ${formatTime(log.retry_after)}` : action}</div>
    </div>
  );
};

// ── live sending view ───────────────────────────────────────

const ProgressModal = ({ view, onClose, onReport }) => {
  const p = view.progress;
  const total = p?.total || view.expected || 0;
  const processed = p ? p.sent + p.failed + p.skipped : 0;
  const done = Boolean(p?.done);
  const preparing = !p || (p.total === 0 && !done);
  const waitingForTomorrow = p && !done && p.queued > 0 && p.waiting_until && new Date(p.waiting_until) - new Date(p.server_time) > 10 * 60 * 1000;
  const phase = done ? (p.status === 'completed' ? 'done' : 'failed') : preparing ? 'preparing' : waitingForTomorrow ? 'waiting' : 'sending';
  const steps = [['preparing', 'Queued'], ['sending', 'Sending'], ['done', 'Done']];
  const stepIndex = phase === 'preparing' ? 0 : phase === 'sending' || phase === 'waiting' ? 1 : 2;
  return (
    <Modal label="Sending campaign" maxWidth={520}>
      <ModalHeader
        title={done ? (phase === 'done' ? 'Campaign sent' : p.status === 'cancelled' ? 'Campaign stopped' : 'Campaign could not be sent') : 'Sending your campaign'}
        subtitle={view.name}
        onClose={onClose}
        extra={!done && <Pill tone="amber"><span className="cmp-pulse" style={{ width: 6, height: 6, borderRadius: 999, background: TONES.amber.fg }} /> Live</Pill>}
      />
      <div style={{ padding: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 18 }}>
          {steps.map(([key, label], i) => (
            <div key={key} style={{ display: 'flex', alignItems: 'center', gap: 8, flex: i < steps.length - 1 ? 1 : 'none' }}>
              <span style={{ width: 24, height: 24, borderRadius: 999, display: 'grid', placeItems: 'center', fontSize: 11, fontWeight: 700, background: i < stepIndex || (done && i === stepIndex) ? (phase === 'failed' && i === 2 ? TONES.red.fg : C.green) : i === stepIndex ? C.accent : '#e2e8f0', color: i <= stepIndex ? '#fff' : C.muted, transition: 'background .3s' }}>
                {i < stepIndex || (done && i === stepIndex) ? (phase === 'failed' && i === 2 ? '!' : '✓') : i + 1}
              </span>
              <span style={{ fontSize: 12, fontWeight: 600, color: i <= stepIndex ? C.text : C.muted }}>{label}</span>
              {i < steps.length - 1 && <span style={{ flex: 1, height: 2, background: i < stepIndex ? C.green : '#e2e8f0', transition: 'background .3s' }} />}
            </div>
          ))}
        </div>

        {phase === 'preparing' && (
          <div style={{ textAlign: 'center', padding: '10px 0 18px' }}>
            <Send size={30} color={C.accent} className="cmp-fly" style={{ margin: '0 auto 10px' }} />
            <p style={{ fontSize: 14, color: C.text, fontWeight: 600 }}>Getting your messages ready…</p>
            <p style={{ fontSize: 12, color: C.muted, marginTop: 4 }}>Checking each contact and lining up the messages.</p>
          </div>
        )}

        {phase !== 'preparing' && (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: C.muted, marginBottom: 6 }}>
              <span>{formatNumber(processed)} of {formatNumber(total)} processed</span>
              <span>{total ? Math.round((processed / total) * 100) : 0}%</span>
            </div>
            <Bar animated={!done} total={total} parts={[[p.sent, C.green], [p.failed, TONES.red.fg], [p.skipped, '#94a3b8']]} height={12} />
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8, marginTop: 14 }}>
              <Stat label="Waiting" value={formatNumber(p.queued)} tone="blue" />
              <Stat label="Sent" value={formatNumber(p.sent)} tone="green" />
              <Stat label="Failed" value={formatNumber(p.failed)} tone="red" />
              <Stat label="Skipped" value={formatNumber(p.skipped)} tone="grey" />
            </div>
            {(p.delivered > 0 || done) && (
              <p style={{ fontSize: 12, color: C.muted, marginTop: 12 }}>
                {formatNumber(p.delivered)} delivered · {formatNumber(p.read)} read{p.replied ? ` · ${formatNumber(p.replied)} replied` : ''} so far. These keep updating as people open your message.
              </p>
            )}
            {phase === 'waiting' && (
              <p style={{ fontSize: 12, color: TONES.amber.fg, background: TONES.amber.bg, border: `1px solid ${TONES.amber.border}`, padding: '9px 11px', borderRadius: 8, marginTop: 12 }}>
                Today's limit is reached. The remaining {formatNumber(p.queued)} will go out automatically from {formatTime(p.waiting_until, { withZone: true })}. You can close this window.
              </p>
            )}
            {done && p.status !== 'cancelled' && p.skipped > 0 && <p style={{ fontSize: 12, color: C.muted, marginTop: 8 }}>Skipped contacts had not agreed to marketing messages, had asked you to stop, or had an invalid number.</p>}
            {!done && p.error && <p style={{ fontSize: 12, color: TONES.amber.fg, marginTop: 12 }}>{p.error}</p>}
            {done && p.status === 'failed' && <p style={{ fontSize: 12, color: TONES.red.fg, marginTop: 8 }}>No message could be sent. Open the report to see why, fix it, and retry the failed messages.</p>}
          </>
        )}
        {view.pollError && <p style={{ fontSize: 12, color: TONES.amber.fg, marginTop: 10 }}>{view.pollError}</p>}
        {!done && <p style={{ fontSize: 11, color: C.dim, marginTop: 12 }}>Sending continues even if you close this window.</p>}
      </div>
      <div style={{ padding: '12px 20px', borderTop: `1px solid ${C.border}`, display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
        {done && <button type="button" onClick={onReport} style={secondaryButton}><BarChart3 size={14} /> View report</button>}
        <button type="button" onClick={onClose} style={done ? primaryButton : secondaryButton}>{done ? 'Done' : 'Close'}</button>
      </div>
    </Modal>
  );
};

export default CampaignsPage;
