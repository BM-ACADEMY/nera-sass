import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FiActivity } from 'react-icons/fi';
import { BRAND, C } from '../../constants/theme.js';
import { api } from '../../services/api.js';
import { useBillingChanged } from '../../hooks/useBillingChanged.js';
import { canSeeDeveloper, dashboardUsage } from './developerPolicy.js';

const BAR = { error: '#ef4444', warn: '#f59e0b', ok: '#16a34a' };
const TEXT = { error: '#b91c1c', warn: '#b45309', ok: C.muted };
const num = (n) => Number(n || 0).toLocaleString('en-IN');

const Figure = ({ label, value }) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
    <span style={{ fontSize: 12, color: C.muted }}>{label}</span>
    <span style={{ fontSize: 18, fontWeight: 700, color: C.text, fontVariantNumeric: 'tabular-nums' }}>{value}</span>
  </div>
);

// Dashboard: Messaging API usage this month. Renders nothing unless the
// workspace has the API switched on and this person may see the Developer
// pages (same rule as the sidebar), so the dashboard is unchanged for others.
export default function ApiUsageDashboardCard() {
  const [card, setCard] = useState(null);
  const [attempt, setAttempt] = useState(0);
  useBillingChanged(useCallback(() => setAttempt((n) => n + 1), []));

  useEffect(() => {
    let active = true;
    api.getTenant()
      .then((tenant) => (canSeeDeveloper(tenant) ? api.getApiUsage() : null))
      .then((summary) => { if (active && summary?.enabled) setCard(dashboardUsage(summary)); })
      .catch(() => {});
    return () => { active = false; };
  }, [attempt]);

  if (!card) return null;
  const tone = card.bar?.tone || 'ok';
  return (
    <div className="dashboard-card" style={{ marginBottom: 20, padding: 18 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 12 }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, fontWeight: 700, color: C.text }}>
          <FiActivity color={C.accent} /> Messaging API this month
        </span>
        <Link to="/developer/usage" style={{ fontSize: 13, fontWeight: 600, color: BRAND.text }}>Usage &amp; Plan →</Link>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 16 }}>
        <Figure label="Sent this month" value={num(card.sent)} />
        <Figure label={card.planName ? `${card.planName} plan left` : 'API plan'} value={card.planLeft === null ? 'No plan' : num(card.planLeft)} />
        <Figure label="Free OTPs left" value={card.freeOtpsLeft === null ? 'None' : num(card.freeOtpsLeft)} />
      </div>
      {card.bar && (
        <div style={{ marginTop: 12 }}>
          <div style={{ height: 8, borderRadius: 999, background: '#f1f5f9', overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${card.bar.percent}%`, borderRadius: 999, background: BAR[tone] }} />
          </div>
          <span style={{ display: 'block', marginTop: 4, fontSize: 12, color: TEXT[tone] }}>{card.bar.label}</span>
        </div>
      )}
    </div>
  );
}
