import React, { useState, useEffect } from 'react';
import { toast } from 'sonner';
import { FiRefreshCw, FiCheckCircle, FiXCircle, FiLoader } from 'react-icons/fi';
import axiosClient from '../api/axiosClient';
import DataTable from './DataTable';
import { ErrorCard, Figures, PageHeader, Panel } from './layout/PageKit';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { Loader } from '@/components/ui/loader';

// Everything on this page is read live from n8n: only the workflows connected
// there (named "Nera WF…") and their real runs. A run whose error branch
// caught a failure (for example the LLM call) is shown as failed, not success.

const STATUSES = [
  { value: 'ALL', label: 'All statuses' },
  { value: 'success', label: 'Success only' },
  { value: 'error', label: 'Failed only' },
];

const fmt = (d) => (d ? new Date(d).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'medium' }) : '—');
const shortName = (name) => String(name || '').replace(/^Nera\s+/i, '');

const RunStatus = ({ status }) => {
  if (status === 'success') return <Badge variant="success"><FiCheckCircle />Success</Badge>;
  if (status === 'error' || status === 'crashed') return <Badge variant="danger"><FiXCircle />Failed</Badge>;
  return <Badge variant="warning"><FiLoader /><span className="capitalize">{status || 'unknown'}</span></Badge>;
};

const WorkflowLogsView = () => {
  const [workflows, setWorkflows] = useState([]);
  const [runs, setRuns] = useState([]);
  const [selectedWorkflow, setSelectedWorkflow] = useState('ALL');
  const [selectedStatus, setSelectedStatus] = useState('ALL');
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchWorkflowData = async () => {
    setLoading(true);
    try {
      const [wf, ex] = await Promise.all([
        axiosClient.get('/admin/n8n/workflows'),
        axiosClient.get('/admin/n8n/executions', {
          params: {
            workflow_id: selectedWorkflow !== 'ALL' ? selectedWorkflow : undefined,
            limit: 100,
          },
        }),
      ]);
      setWorkflows(wf.data?.workflows || []);
      // n8n filters by its own status; a caught error is still "success" there.
      const rows = ex.data?.executions || [];
      setRuns(selectedStatus === 'ALL' ? rows : rows.filter((r) => r.status === selectedStatus));
      setError(null);
    } catch (err) {
      setError(err.response?.data?.error || 'Could not reach n8n');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWorkflowData();
    const timer = setInterval(fetchWorkflowData, 30000);
    return () => clearInterval(timer);
  }, [selectedWorkflow, selectedStatus]);

  const openRun = async (run) => {
    setDetail({ ...run, loading: true });
    try {
      const { data } = await axiosClient.get(`/admin/n8n/executions/${run.id}`);
      setDetail({ ...run, ...data.execution });
    } catch (err) {
      toast.error(err.response?.data?.error || 'Could not load the run');
      setDetail(null);
    }
  };

  const published = workflows.filter((w) => w.active).length;
  const succeeded = runs.filter((r) => r.status === 'success').length;
  const failed = runs.filter((r) => r.status === 'error' || r.status === 'crashed').length;

  const columns = [
    { key: 'workflow_name', title: 'Workflow', width: 200, render: (r) => <span className="text-sm font-semibold text-slate-900">{shortName(r.workflow_name)}</span> },
    { key: 'status', title: 'Status', width: 110, render: (r) => <RunStatus status={r.status} /> },
    {
      key: 'tenant_name',
      title: 'Workspace / Lead',
      width: 190,
      render: (r) => (r.tenant_id == null
        ? <span className="text-muted-foreground">—</span>
        : <span className="text-xs text-slate-700">{r.tenant_name || `#${r.tenant_id}`}{r.lead_id ? ` · lead #${r.lead_id}` : ''}</span>),
    },
    {
      key: 'last_node',
      title: 'Result',
      wide: true,
      render: (r) => (r.error
        ? <span className="text-[13px] break-words text-red-700">{r.error.node}: {r.error.message}</span>
        : <span className="text-[13px] text-slate-700">Ended at {r.last_node || '—'}</span>),
    },
    { key: 'started_at', title: 'Started', width: 160, render: (r) => <span className="text-xs text-muted-foreground">{fmt(r.started_at)}</span> },
    { key: 'duration_ms', title: 'Took', width: 70, render: (r) => <span className="text-xs tabular-nums">{r.duration_ms == null ? '—' : `${(r.duration_ms / 1000).toFixed(1)}s`}</span> },
    { key: 'id', title: 'Run', width: 100, render: (r) => <Button variant="outline" size="sm" onClick={() => openRun(r)}>#{r.id}</Button> },
  ];

  const first = loading && !workflows.length && !runs.length;
  if (error && !workflows.length) {
    return (
      <>
        <PageHeader title="Workflow logs" text="Live from n8n: the connected workflows and their runs." />
        <ErrorCard title="Could not load the workflows" error={error} onRetry={fetchWorkflowData} />
      </>
    );
  }

  return (
    <>
      <PageHeader title="Workflow logs" text="Live from n8n: the connected workflows and their runs.">
        <Button variant="outline" onClick={fetchWorkflowData} disabled={loading}>
          <FiRefreshCw className={cn(loading && 'animate-spin')} /> Refresh
        </Button>
      </PageHeader>
      {error && <p role="alert" className="text-sm text-destructive">Refresh failed: {error}. Showing the last loaded runs.</p>}

      <Figures loading={first} rows={[
        { label: 'Published', value: `${published} of ${workflows.length}` },
        { label: 'Runs shown', value: runs.length },
        { label: 'Success rate', value: runs.length ? `${Math.round((succeeded / runs.length) * 100)}%` : '—' },
        { label: 'Failed', value: failed, tone: failed ? 'text-red-700' : undefined },
      ]} />

      {(first || workflows.length > 0) && (
        <Panel title="Workflows" text="Choose one to see only its runs.">
          {first && <div role="status" aria-label="Loading" className="flex flex-col gap-4 p-6"><Skeleton className="h-4 w-2/5" /><Skeleton className="h-4 w-1/2" /><Skeleton className="h-4 w-1/3" /></div>}
          <ul className="mt-4 divide-y divide-border overflow-hidden rounded-b-2xl border-t border-border empty:hidden">
            {workflows.map((w) => {
              const chosen = selectedWorkflow === w.id;
              return (
                <li key={w.id}>
                  <button type="button" aria-pressed={chosen} onClick={() => setSelectedWorkflow(chosen ? 'ALL' : w.id)}
                    className={cn('grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-5 py-3 text-left transition-colors outline-none focus-visible:bg-muted sm:px-6 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.4fr)_7.5rem]', chosen ? 'bg-blue-50' : 'hover:bg-muted/60')}>
                    <span className="text-sm font-semibold break-words text-slate-900">{shortName(w.name)}</span>
                    <span className="text-[13px] break-words text-muted-foreground max-md:col-span-2 max-md:row-start-2">{w.trigger || 'No trigger'}</span>
                    <span className="text-[13px] text-muted-foreground max-md:col-span-2 max-md:row-start-3">{w.last_execution ? `Last run ${fmt(w.last_execution.started_at)}` : 'Never run'}</span>
                    <span className="justify-self-end"><Badge variant={w.active ? 'success' : 'muted'}>{w.active ? 'Published' : 'Not published'}</Badge></span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Panel>
      )}

      <Panel title="Runs" text="Newest first. A run whose error was caught still counts as failed." action={(
        <div className="flex items-center gap-2 max-sm:w-full">
          <Select value={selectedWorkflow} onValueChange={setSelectedWorkflow}>
            <SelectTrigger className="w-full sm:w-56" aria-label="Workflow"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All workflows</SelectItem>
              {workflows.map((w) => <SelectItem key={w.id} value={w.id}>{shortName(w.name)}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={selectedStatus} onValueChange={setSelectedStatus}>
            <SelectTrigger className="w-full sm:w-36" aria-label="Status"><SelectValue /></SelectTrigger>
            <SelectContent>
              {STATUSES.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      )}>
      {detail && (
        <div className="mx-5 mt-4 flex flex-col gap-2 rounded-lg bg-slate-50 px-4 py-3 text-sm sm:mx-6">
          <div className="flex items-center justify-between">
            <span className="font-semibold">{shortName(detail.workflow_name)} · run #{detail.id}</span>
            <Button variant="ghost" size="sm" onClick={() => setDetail(null)}>Close</Button>
          </div>
          {detail.loading ? <Loader size="section" /> : (
            <>
              {detail.error && (
                <div className="text-red-700">
                  {detail.error.handled ? 'Run finished, but ' : 'Failed at '}<b>{detail.error.node || 'unknown node'}</b>
                  {detail.error.handled ? ' failed' : ''}: {detail.error.message}
                </div>
              )}
              <div className="flex flex-wrap gap-1.5">
                {(detail.nodes || []).map((n) => (
                  <Badge key={n.name} variant={n.status === 'error' ? 'danger' : 'success'} title={n.error || ''}>{n.name}</Badge>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      <div className="mt-4 overflow-hidden rounded-b-2xl border-t border-border">
        <DataTable columns={columns} data={runs} loading={loading} pageSize={12} emptyText="No runs to show" />
      </div>
      </Panel>
    </>
  );
};

export default WorkflowLogsView;
