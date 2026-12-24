import { useEffect, useReducer, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { api } from '../services/api.js';
import { NoticesContext } from '../hooks/useNotices.js';
import { useApiOnly } from '../views/developer/ApiOnlyContext.js';

// The header and full workspace dashboard share one poll and one read state.
export default function NoticesProvider({ children }) {
  const apiOnly = useApiOnly();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [revision, reload] = useReducer(n => n + 1, 0);

  useEffect(() => {
    let active = true;
    api.getNotices().then(result => {
      if (!active) return;
      // Wallet alerts concern AI replies, which API-only workspaces don't use.
      const notices = result.notices.filter(n => !apiOnly || n.type !== 'wallet_low');
      setData({ notices, unread: apiOnly ? notices.filter(n => !n.read).length : result.unread });
      setFailed(false);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [revision, apiOnly]);

  useEffect(() => {
    const timer = setInterval(reload, 60000);
    return () => clearInterval(timer);
  }, [reload]);

  const markRead = async (id) => {
    try {
      if (id == null) await api.markAllNoticesRead();
      else await api.markNoticeRead(id);
      reload();
    } catch {
      toast.error('Could not mark notifications as read. Please try again.');
    }
  };

  const open = (notice) => {
    if (!notice.read) markRead(notice.id);
    if (notice.action_path) navigate(notice.action_path === '/settings/whatsapp' ? '/whatsapp' : notice.action_path);
  };

  return (
    <NoticesContext.Provider value={{
      notices: data?.notices ?? [], unread: data?.unread ?? 0, loading: !data && !failed,
      failed, reload, open, markAllRead: () => markRead(),
    }}>
      {children}
    </NoticesContext.Provider>
  );
}
