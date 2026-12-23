import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { Button, Card, ErrorBox, Input, Notice } from '../../components/ui';

export default function ChangePassword() {
  const auth = useAuth();
  const nav = useNavigate();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const forced = auth.user?.mustChangePassword;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setErr(null);
    if (form.newPassword !== form.confirm) { setErr(new Error('Passwords do not match')); return; }
    if (form.newPassword === form.currentPassword) { setErr(new Error(`Your new password cannot be the same as your ${forced ? 'temporary' : 'current'} password. Choose a different one.`)); return; }
    setBusy(true);
    try {
      await api.post('/auth/change-password', { currentPassword: form.currentPassword, newPassword: form.newPassword });
      await auth.refresh();
      nav('/app', { replace: true });
    } catch (x) { setErr(x); } finally { setBusy(false); }
  };
  return (
    <div className="mx-auto max-w-md">
      <Card title="Change password">
        <form onSubmit={submit} className="space-y-4">
          {forced && <Notice tone="amber">For your security, please replace the temporary password before continuing.</Notice>}
          <Input label={forced ? 'Temporary password' : 'Current password'} type="password" autoComplete="current-password" required value={form.currentPassword} onChange={set('currentPassword')} />
          <Input label="New password" type="password" autoComplete="new-password" required hint={`At least 8 characters with letters and numbers. It must be different from your ${forced ? 'temporary' : 'current'} password.`} value={form.newPassword} onChange={set('newPassword')} />
          <Input label="Confirm new password" type="password" autoComplete="new-password" required value={form.confirm} onChange={set('confirm')} />
          <ErrorBox error={err} />
          <Button type="submit" loading={busy} className="w-full">Update password</Button>
        </form>
      </Card>
    </div>
  );
}
