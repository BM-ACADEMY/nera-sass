import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { FiUser, FiPhone, FiMail, FiLock } from 'react-icons/fi';
import axiosClient from '../../api/axiosClient';
import { FormField, IconInput } from '../FormField';
import { SettingsPageHeader } from './SettingsPageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Spinner } from '@/components/ui/spinner';

const when = (value) => (value ? new Date(value).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : 'Never');

const ProfileSettings = ({ account, userProfile, onSaved }) => {
  const source = account || userProfile;
  const [form, setForm] = useState({ name: '', phone: '' });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (source) setForm({ name: source.name || '', phone: source.phone || '' });
  }, [source?.name, source?.phone]); // eslint-disable-line react-hooks/exhaustive-deps

  const dirty = source && (form.name !== (source.name || '') || form.phone !== (source.phone || ''));

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await axiosClient.patch('/auth/profile', { name: form.name, phone: form.phone });
      toast.success('Profile saved');
      onSaved?.();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Could not save the profile');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <SettingsPageHeader section="profile" />
      <div>
        <Card>
          <CardContent>
            <form onSubmit={save} className="flex flex-col gap-4">
              <FormField label="Full name" htmlFor="name">
                <IconInput id="name" icon={FiUser} value={form.name} maxLength={80} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
              </FormField>
              <FormField label="Phone number" htmlFor="phone" hint="With country code, for example +91 98765 43210">
                <IconInput id="phone" icon={FiPhone} value={form.phone} maxLength={20} placeholder="+91" onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} />
              </FormField>
              <FormField label="Sign-in email" htmlFor="email" hint="Your login. Ask the Admin (Owner) to change it.">
                <div className="relative">
                  <IconInput id="email" icon={FiMail} value={source?.email || ''} readOnly disabled className="pr-9" />
                  <FiLock className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground" />
                </div>
              </FormField>
              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <span className="mr-auto text-xs text-muted-foreground">Last sign-in: {account ? when(account.last_login) : '—'}</span>
                <Button type="button" variant="outline" disabled={!dirty || saving} onClick={() => setForm({ name: source?.name || '', phone: source?.phone || '' })}>Cancel</Button>
                <Button type="submit" disabled={!dirty || saving}>{saving && <Spinner />} Save changes</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default ProfileSettings;
