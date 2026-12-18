import React from 'react';
import { FiUser, FiShield, FiLock, FiMonitor } from 'react-icons/fi';

// Settings sections; each opens its own page at /dashboard/settings/<slug>.
export const SETTINGS_SECTIONS = {
  profile: { title: 'Profile', icon: FiUser, text: 'Your name, phone number and sign-in email.' },
  'two-step': { title: 'Two-step verification', icon: FiShield, text: 'Authenticator app, email or WhatsApp codes, and recovery codes.' },
  password: { title: 'Password & sessions', icon: FiLock, text: 'Change your password or sign out of every device.' },
  sessions: { title: 'My sessions', icon: FiMonitor, text: 'Where you are signed in. Sign out a device you do not recognise.' },
};
// Opened by its address only; not in the list.
const SYSTEM = { title: 'System', text: 'How this server is running.' };

// Title of one settings page; the list of sections is beside it.
export const SettingsPageHeader = ({ section }) => {
  const meta = SETTINGS_SECTIONS[section] || SYSTEM;
  return (
    <div className="mb-5">
      <h2 className="text-lg font-bold tracking-tight text-slate-900">{meta.title}</h2>
      <p className="mt-0.5 text-sm text-muted-foreground">{meta.text}</p>
    </div>
  );
};
