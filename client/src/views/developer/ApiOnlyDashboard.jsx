import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FiBookOpen, FiFileText, FiInfo, FiKey, FiList, FiSmartphone } from 'react-icons/fi';
import { api } from '../../services/api.js';
import { useAuth } from '../../hooks/useAuth.js';
import NoticesBox from '../../components/NoticesBox.jsx';
import ApiUsageDashboardCard from './ApiUsageDashboardCard.jsx';

// Dashboard for API only workspaces (Messaging API customers): this month's
// API usage and shortcuts to the pages they use. No leads, chat or payments.
const SHORTCUTS = [
  { to: '/developer/api-keys', icon: FiKey, title: 'API Keys', text: 'Create a key for your app, or revoke one.', owner: true },
  { to: '/developer/delivery-log', icon: FiList, title: 'Delivery Log', text: 'Every OTP and notification, with its status.', owner: true },
  { to: '/developer/docs', icon: FiBookOpen, title: 'API Docs', text: 'Endpoints, code examples and error codes.' },
  { to: '/templates', icon: FiFileText, title: 'Templates', text: 'Your OTP and notification templates.' },
  { to: '/whatsapp', icon: FiSmartphone, title: 'WhatsApp Number', text: 'The number your messages go from.', owner: true },
];

export default function ApiOnlyDashboard() {
  const { user } = useAuth();
  const [enabled, setEnabled] = useState(null);

  useEffect(() => {
    let active = true;
    api.getTenant()
      .then((data) => { if (active) setEnabled(Boolean(data?.tenant?.messaging_api_enabled ?? data?.messaging_api_enabled)); })
      .catch(() => { if (active) setEnabled(null); });
    return () => { active = false; };
  }, []);

  const shortcuts = SHORTCUTS.filter((s) => !s.owner || user?.role === 'owner');

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 p-4 sm:p-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Welcome{user?.name ? `, ${user.name}` : ''}</h1>
        <p className="mt-1 text-sm text-slate-500">Your OTP and notification API at a glance.</p>
      </div>

      {/* The wallet pays for AI replies, which API only workspaces do not have. */}
      <NoticesBox hideTypes={['wallet_low']} />

      {enabled === false && (
        <div className="flex items-start gap-3 rounded-xl bg-amber-50 p-4 text-sm text-amber-800 ring-1 ring-amber-200">
          <FiInfo className="mt-0.5 shrink-0" />
          <div>
            <div className="font-semibold">The Messaging API is not switched on yet</div>
            <div className="mt-0.5 text-xs">Getnera switches it on once your plan and WhatsApp number are set. Contact us if you are waiting.</div>
          </div>
        </div>
      )}

      <ApiUsageDashboardCard />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {shortcuts.map(({ to, icon: Icon, title, text }) => (
          <Link key={to} to={to} className="group flex items-start gap-3 rounded-xl bg-white p-4 ring-1 ring-slate-200 transition hover:ring-blue-300 hover:shadow-sm">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-lg text-blue-600"><Icon /></span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-slate-900 group-hover:text-blue-700">{title}</span>
              <span className="mt-0.5 block text-xs text-slate-500">{text}</span>
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
