import { useCallback, useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { api } from '../../services/api.js';
import { canSeeTeam } from '../settings/teamPolicy.js';
import { ErrorCard, HeaderSkeleton, Page } from '../../components/layout/PageKit.jsx';
import { TeamSection } from '../settings/TeamSection.jsx';
import { Skeleton } from '@/components/ui/skeleton';

// /team: staff management, its own sidebar page. Shown only with the server's
// view_team permission (GET /api/tenant); the server checks every call again.
export default function TeamPage() {
  const [data, setData] = useState(null); // { tenantInfo, me }
  const [error, setError] = useState('');

  const load = useCallback(() => {
    Promise.all([api.getTenant(), api.getMe()])
      .then(([tenantInfo, me]) => { setData({ tenantInfo, me }); setError(''); })
      .catch((err) => setError(err.message || 'Please check your connection and try again.'));
  }, []);
  useEffect(() => { load(); }, [load]);

  if (data && !canSeeTeam(data.tenantInfo?.permissions)) return <Navigate to="/dashboard" replace />;

  return (
    <Page>
      {data ? <TeamSection {...data} /> : error
        ? <ErrorCard title="The team could not be loaded" error={error} onRetry={load} />
        : <><HeaderSkeleton /><Skeleton className="h-24 rounded-2xl" /><Skeleton className="h-64 rounded-2xl" /></>}
    </Page>
  );
}
