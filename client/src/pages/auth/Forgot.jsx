import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api';
import { Button, Card, ErrorBox, Input, Notice } from '../../components/ui';

export default function Forgot() {
  const [step, setStep] = useState(1);
  const [form, setForm] = useState({ email: '', code: '', newPassword: '', confirm: '' });
  const [info, setInfo] = useState(null);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const request = async (e) => {
    e.preventDefault(); setErr(null); setBusy(true);
    try { setInfo(await api.post('/auth/forgot', { email: form.email })); setStep(2); } catch (x) { setErr(x); } finally { setBusy(false); }
  };
  const reset = async (e) => {
    e.preventDefault(); setErr(null);
    if (form.newPassword !== form.confirm) { setErr(new Error('Passwords do not match')); return; }
    setBusy(true);
    try { setInfo(await api.post('/auth/reset', { email: form.email, code: form.code, newPassword: form.newPassword })); setStep(3); } catch (x) { setErr(x); } finally { setBusy(false); }
  };
  return (
    <div className="mx-auto max-w-md">
      <Card title="Reset your password">
        {step === 1 && (
          <form onSubmit={request} className="space-y-4">
            <p className="text-sm text-slate-600">Enter your registered email. We will send a one-time code to verify it is you.</p>
            <Input label="Email" type="email" required value={form.email} onChange={set('email')} />
            <ErrorBox error={err} />
            <Button type="submit" loading={busy} className="w-full">Send reset code</Button>
          </form>
        )}
        {step === 2 && (
          <form onSubmit={reset} className="space-y-4">
            <Notice>{info?.message}{info?.devOtp && <span className="block text-xs">Development code: <strong>{info.devOtp}</strong></span>}</Notice>
            <Input label="Verification code" inputMode="numeric" maxLength={6} required value={form.code} onChange={set('code')} />
            <Input label="New password" type="password" autoComplete="new-password" required hint="At least 8 characters with letters and numbers. It must be different from your current password." value={form.newPassword} onChange={set('newPassword')} />
            <Input label="Confirm new password" type="password" autoComplete="new-password" required value={form.confirm} onChange={set('confirm')} />
            <ErrorBox error={err} />
            <Button type="submit" loading={busy} className="w-full">Reset password</Button>
          </form>
        )}
        {step === 3 && (
          <div className="space-y-4">
            <Notice tone="green">{info?.message}</Notice>
            <Link to="/login" className="inline-block text-sm font-medium text-brand-600 hover:underline">Go to sign in →</Link>
          </div>
        )}
        {step < 3 && <p className="mt-4 text-sm"><Link to="/login" className="text-brand-600 hover:underline">Back to sign in</Link></p>}
      </Card>
    </div>
  );
}
