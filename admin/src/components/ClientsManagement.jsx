import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import axiosClient from '../api/axiosClient';
import { subscribeLocked } from '../api/lockState';
import { useLiveRefresh } from '../api/realtime';
import MetaInventoryCard from './clients/MetaInventoryCard';
import { CardsSkeleton, ErrorCard, PageHeader, Panel, TableSkeleton } from './layout/PageKit';

const EMPTY_INVENTORY = { wabas: [], phone_numbers: [], template_summary: [], workspaces: [], last_sync: null };

// Last loaded inventory, kept while the admin panel is open.
let cachedInventory = null;
subscribeLocked((locked) => { if (locked) cachedInventory = null; });

// Platform WhatsApp numbers: add a number to a WABA in Meta, sync, then
// assign it to one workspace. Workspaces themselves are created by
// Provision Workspace and are never created or changed here.
const ClientsManagement = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const focusTenantId = Number(searchParams.get('workspace')) || null;
  const [inventory, setInventory] = useState(cachedInventory || EMPTY_INVENTORY);
  const [status, setStatus] = useState(cachedInventory ? 'ready' : 'loading'); // loading | ready | error
  const [error, setError] = useState('');

  const fetchInventory = async ({ quiet = false } = {}) => {
    if (!quiet) setStatus((s) => (s === 'ready' ? s : 'loading'));
    try {
      const { data } = await axiosClient.get('/admin/meta/whatsapp/inventory');
      cachedInventory = { ...EMPTY_INVENTORY, ...data };
      setInventory(cachedInventory);
      setStatus('ready');
    } catch (err) {
      const message = err.response?.data?.error || 'Failed to load the Meta WhatsApp inventory';
      setError(message);
      setStatus((s) => (s === 'ready' ? s : 'error'));
      if (quiet) toast.error(message);
    }
  };

  useEffect(() => {
    fetchInventory();
  }, []);

  // A number assigned or a workspace created elsewhere shows up here at once.
  useLiveRefresh(() => fetchInventory({ quiet: true }));

  const clearFocus = () => {
    searchParams.delete('workspace');
    setSearchParams(searchParams, { replace: true });
  };

  return (
    <>
      <PageHeader title="WhatsApp numbers" text="Add a number to a WhatsApp account, sync, then assign it. One number for each workspace." />

      {status === 'loading' && <><CardsSkeleton height="h-24" /><Panel className="overflow-hidden"><TableSkeleton /></Panel></>}
      {status === 'error' && <ErrorCard title="Could not load the WhatsApp numbers" error={error} onRetry={() => fetchInventory()} />}

      {status === 'ready' && (
        <MetaInventoryCard
          inventory={inventory}
          onRefresh={() => fetchInventory({ quiet: true })}
          focusTenantId={focusTenantId}
          onClearFocus={clearFocus}
        />
      )}
    </>
  );
};

export default ClientsManagement;
