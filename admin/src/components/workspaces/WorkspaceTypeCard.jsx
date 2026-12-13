import React, { useState } from 'react';
import { toast } from 'sonner';
import { FiLayers } from 'react-icons/fi';
import axiosClient from '../../api/axiosClient';
import ConfirmDialog from '../ConfirmDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

// Workspace type: Full (the whole app) or API only (Messaging API customers:
// Dashboard, WhatsApp Number, Templates, Team and Developer only). Founder
// only on the server (platform.messaging_api.manage).
const TYPES = {
  full: { label: 'Full', description: 'Every page of the app.' },
  api_only: { label: 'API only', description: 'Dashboard, WhatsApp Number, Templates, Team and Developer pages only. Leads, chat, campaigns, AI Brain, plugins and reports are hidden and refused.' },
};

const WorkspaceTypeCard = ({ tenantId, type, onChanged }) => {
  const current = type === 'api_only' ? 'api_only' : 'full';
  const [confirm, setConfirm] = useState(null);

  const ask = (next) => setConfirm({
    title: `Make this workspace ${TYPES[next].label}?`,
    description: TYPES[next].description,
    actionLabel: `Set to ${TYPES[next].label}`,
    run: async () => {
      try {
        await axiosClient.put(`/admin/tenants/${tenantId}/workspace-type`, { workspace_type: next });
        toast.success(`Workspace type set to ${TYPES[next].label}`);
        onChanged?.();
      } catch (err) {
        toast.error(err.response?.data?.error || 'Could not change the workspace type');
      }
    },
  });

  return (
    <Card className="gap-4">
      <CardHeader className="px-4 sm:px-6">
        <CardTitle className="flex items-center gap-2 text-[15px]"><FiLayers className="text-primary" /> Workspace type</CardTitle>
        <CardDescription className="mt-1 text-xs">{TYPES[current].description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-2 px-4 sm:px-6">
        <Badge variant="outline">{TYPES[current].label}</Badge>
        {Object.keys(TYPES).filter((t) => t !== current).map((t) => (
          <Button key={t} size="sm" variant="outline" onClick={() => ask(t)}>Change to {TYPES[t].label}</Button>
        ))}
      </CardContent>
      <ConfirmDialog confirm={confirm} onClose={() => setConfirm(null)} />
    </Card>
  );
};

export default WorkspaceTypeCard;
