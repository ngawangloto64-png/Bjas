import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { KeyRound } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { Button, Card, ErrorBox, Input, Notice } from '../../components/ui';
import NdiButton from '../../components/ndi/NdiButton';
import NdiModal from '../../components/ndi/NdiModal';

/**
 * Bhutan NDI entry point: the spec-compliant "Login with Bhutan NDI" button, which opens the
 * NDI QR/deep-link popup. Calls onVerified(statusResponse) once the wallet presentation is verified.
 */
export function NdiPanel({ onVerified, purpose = 'sign in', label = 'Login with Bhutan NDI', showHint = true, ndiPurpose = 'login' }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col items-center gap-2">
      <NdiButton label={label} onClick={() => setOpen(true)} />
      {showHint && <p className="text-center text-xs text-slate-500">Use the Bhutan National Digital Identity (Bhutan NDI) wallet to {purpose}. Your CID and name are shared securely from your verified digital identity.</p>}
      <NdiModal open={open} purpose={ndiPurpose} onClose={() => setOpen(false)} onVerified={(s) => { setOpen(false); onVerified(s); }} />
    </div>
  );
}

export default function Login() {
  const auth = useAuth();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const next = sp.get('next') || '/app';
  const [form, setForm] = useState({ email: '', password: '', code: '' });
  const [mfa, setMfa] = useState(null);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const [noAccount, setNoAccount] = useState(null);

  useEffect(() => { if (auth.user) nav(next, { replace: true }); }, [auth.user, nav, next]);

  const finish = (data) => { auth.signIn(data); nav(data.user?.mustChangePassword ? '/app/change-password' : next, { replace: true }); };
  const submit = async (e) => {
    e.preventDefault(); setErr(null); setBusy(true);
    try {
      if (!mfa) {
        const r = await api.post('/auth/login', { email: form.email, password: form.password });
        if (r.mfaRequired) setMfa(r); else finish(r);
      } else finish(await api.post('/auth/login/verify', { email: mfa.email, code: form.code }));
    } catch (x) { setErr(x); } finally { setBusy(false); }
  };
  const resend = async () => { setErr(null); try { setMfa(await api.post('/auth/login', { email: form.email, password: form.password })); } catch (x) { setErr(x); } };

  return (
    <div className="mx-auto max-w-md">
      <Card>
        <div className="mb-4 text-center">
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-brand-700"><KeyRound className="h-6 w-6" /></div>
          <h1 className="text-xl font-semibold text-slate-900">Sign in to BJAS</h1>
          <p className="text-sm text-slate-500">Journal & Research Management System</p>
        </div>
        {noAccount ? (
          <div className="space-y-3">
            <Notice tone="amber">Your identity (<strong>{noAccount.identity?.name}</strong>) was verified, but there is no BJAS account linked to this CID yet.</Notice>
            <p className="text-sm text-slate-600">Author accounts are created automatically once your first manuscript passes initial screening. You can upload a manuscript now, or request a reviewer account.</p>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => nav('/submit')}>Upload manuscript</Button>
              <Button variant="secondary" onClick={() => nav('/register')}>Request an account</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            {!mfa && (
              <>
                <NdiPanel showHint={false} onVerified={(s) => (s.token ? finish(s) : setNoAccount(s))} />
                <div className="flex items-center gap-3 text-xs font-medium uppercase text-slate-400"><span className="h-px flex-1 bg-slate-300/70" />or sign in with email<span className="h-px flex-1 bg-slate-300/70" /></div>
              </>
            )}
            <form onSubmit={submit} className="space-y-4">
            {!mfa ? (
              <>
                <Input label="Email" type="email" autoComplete="username" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
                <Input label="Password" type="password" autoComplete="current-password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
              </>
            ) : (
              <>
                <Notice>A 6-digit verification code has been sent to <strong>{mfa.email}</strong>.{mfa.devOtp && <span className="block text-xs">Development code: <strong>{mfa.devOtp}</strong></span>}</Notice>
                <Input label="Verification code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required autoFocus value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.replace(/\D/g, '') })} />
                <div className="flex justify-between text-sm">
                  <button type="button" className="text-brand-600 hover:underline" onClick={resend}>Resend code</button>
                  <button type="button" className="text-slate-500 hover:underline" onClick={() => { setMfa(null); setForm({ ...form, code: '' }); }}>Use a different account</button>
                </div>
              </>
            )}
            <ErrorBox error={err} />
            <Button type="submit" loading={busy} className="w-full">{mfa ? 'Verify & sign in' : 'Continue'}</Button>
            <div className="flex justify-between text-sm">
              <Link to="/forgot-password" className="text-brand-600 hover:underline">Forgot password?</Link>
              <Link to="/register" className="text-brand-600 hover:underline">Register as reviewer/author</Link>
            </div>
          </form>
          </div>
        )}
      </Card>
      <p className="mt-4 text-center text-sm text-slate-500">Submitting a manuscript for the first time? <Link to="/submit" className="text-brand-600 hover:underline">Upload without an account</Link></p>
    </div>
  );
}
