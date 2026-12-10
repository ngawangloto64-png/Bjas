import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api';
import { fmtDateTime } from '../../lib/format';
import { Button, Card, ErrorBox, Input, Notice, PageHeader } from '../../components/ui';

export default function Track() {
  const [form, setForm] = useState({ code: '', email: '' });
  const [res, setRes] = useState(null);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr(null); setRes(null);
    try { setRes(await api.get('/public/track', form)); } catch (x) { setErr(x); } finally { setBusy(false); }
  };
  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title="Track your submission" subtitle="Enter your Manuscript ID and the corresponding author's email" />
      <Card>
        <form onSubmit={submit} className="space-y-4">
          <Input label="Manuscript ID" required placeholder="BJAS-MS-2026-0001" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
          <Input label="Corresponding author email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <Button type="submit" loading={busy}>Check status</Button>
        </form>
      </Card>
      <div className="mt-4 space-y-3">
        <ErrorBox error={err} />
        {res && (
          <Notice tone="green">
            <p className="font-semibold">{res.code} — {res.title}</p>
            <p className="mt-1">Current status: <strong>{res.status}</strong></p>
            <p className="text-xs">Last updated {fmtDateTime(res.updatedAt)}</p>
          </Notice>
        )}
        <p className="text-sm text-slate-500">For full details, including reviewer comments, <Link to="/login" className="text-brand-600 hover:underline">sign in</Link> to your author account.</p>
      </div>
    </div>
  );
}
