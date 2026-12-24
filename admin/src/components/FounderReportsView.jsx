import React, { useState, useEffect } from 'react';
import { toast } from 'sonner';
import { FiRefreshCw } from 'react-icons/fi';
import axiosClient from '../api/axiosClient';
import DataTable from './DataTable';
import { ErrorCard, Figures, PageHeader, Panel } from './layout/PageKit';
import ConfirmDeleteButton from './ConfirmDeleteButton';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

// Shown as-is from the API: a missing value is a dash, never a made-up 0.
const shown = (value) => (value === null || value === undefined ? '—' : Number(value).toLocaleString('en-IN'));

const FounderReportsView = () => {
  const [snapshot, setSnapshot] = useState(null);
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchFounderData = async () => {
    setLoading(true);
    try {
      const res = await axiosClient.get('/admin/reports/founder-dashboard');
      setSnapshot(res.data?.snapshot || null);
      setReports(res.data?.reports || []);
      setError('');
    } catch (err) {
      setError(err.response?.data?.error || 'Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchFounderData();
  }, []);

  const handleDeleteReport = async (id) => {
    try {
      await axiosClient.delete(`/admin/workflows/logs/${id}`);
      toast.success('Report removed');
      fetchFounderData();
    } catch (err) {
      toast.error('Failed to remove report');
    }
  };

  const columns = [
    {
      key: 'created_at',
      title: 'Report date',
      width: 200,
      render: (r) => (
        <span className="font-medium text-slate-700 md:whitespace-nowrap">
          {r.created_at ? new Date(r.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'}
        </span>
      ),
    },
    {
      key: 'message',
      title: 'Summary',
      wide: true,
      render: (r) => (
        <div className="max-w-3xl text-sm leading-relaxed whitespace-pre-wrap text-slate-700">
          {r.message || 'Automated daily report generated without narrative.'}
        </div>
      ),
    },
    {
      key: 'actions',
      title: '',
      width: 80,
      render: (r) => <ConfirmDeleteButton title="Delete this report?" onConfirm={() => handleDeleteReport(r.id)} />,
    },
  ];

  return (
    <>
      <PageHeader title="Founder reports" text="Platform totals and the automated daily report.">
        <Button variant="outline" onClick={fetchFounderData} disabled={loading}>
          <FiRefreshCw className={cn(loading && 'animate-spin')} /> Refresh
        </Button>
      </PageHeader>

      {error && !snapshot ? <ErrorCard title="Could not load the founder reports" error={error} onRetry={fetchFounderData} /> : (
        <>
          {error && <p role="alert" className="text-sm text-destructive">Refresh failed: {error}</p>}
          <Figures className="sm:grid-cols-3" loading={loading && !snapshot} rows={[
            { label: 'Workspaces', value: shown(snapshot?.totalWorkspaces) },
            { label: 'Platform users', value: shown(snapshot?.totalUsers) },
            { label: 'Leads managed', value: shown(snapshot?.totalLeads) },
          ]} />
          <Panel title="Daily reports" text="Written by workflow WF06, newest first.">
            <div className="mt-4 overflow-hidden rounded-b-2xl border-t border-border">
              <DataTable columns={columns} data={reports} loading={loading} pageSize={8} emptyText="No daily reports yet" />
            </div>
          </Panel>
        </>
      )}
    </>
  );
};

export default FounderReportsView;
