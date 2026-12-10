import { useEffect, useRef, useState } from 'react';
import { Camera, KeyRound, Lock } from 'lucide-react';
import { api, publicImage } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useMaster } from '../../lib/hooks';
import { ROLE_LABELS } from '../../lib/format';
import { Badge, Button, Card, Checkbox, ErrorBox, Grid, Input, LinkButton, PageHeader, PhoneInput, Select, Spinner, useAction } from '../../components/ui';

const FIELDS = [
  ['firstName', 'First name', 'nonBt'], ['middleName', 'Middle name', 'nonBt'], ['lastName', 'Last name', 'nonBt'],
  ['agency', 'Agency'], ['division', 'Division'], ['designation', 'Designation'], ['affiliation', 'Affiliation'], ['academicQualification', 'Academic qualification'],
  ['qualification', 'Qualification'], ['orcid', 'ORCID iD'], ['alternativeEmail', 'Alternative email'],
];

export default function Profile() {
  const { refresh } = useAuth();
  const [p, setP] = useState(null);
  const [err, setErr] = useState(null);
  const [run, busy] = useAction();
  const fileRef = useRef(null);
  const quals = useMaster('HIGHEST_QUALIFICATION');
  const countries = useMaster('COUNTRY');
  useEffect(() => { api.get('/users/me/profile').then(setP).catch(setErr); }, []);
  if (err) return <ErrorBox error={err} />;
  if (!p) return <Spinner />;
  const locked = new Set(p.lockedFields || []);
  const set = (k) => (e) => setP({ ...p, [k]: e.target.value });
  const save = () => run(() => api.put('/users/me/profile', p), 'Profile updated').then((u) => { setP(u); refresh(); }).catch(() => {});
  const uploadImage = async (file) => {
    if (!file) return;
    const f = new FormData();
    f.append('image', file);
    const r = await run(() => api.upload('/users/me/profile/image', f), 'Photo updated');
    setP({ ...p, image: r.image }); refresh();
  };
  const lockNote = (k) => (locked.has(k) ? 'Retrieved from NDI / ZESt – not editable' : undefined);
  return (
    <div className="space-y-5">
      <PageHeader title="My profile" actions={<LinkButton variant="secondary" to="/app/change-password" icon={KeyRound}>Change password</LinkButton>} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <div className="flex flex-col items-center text-center">
            <div className="relative">
              {p.image ? <img src={publicImage(p.image)} alt="" className="h-28 w-28 rounded-full object-cover" /> : <div className="flex h-28 w-28 items-center justify-center rounded-full bg-brand-100 text-3xl font-semibold text-brand-700">{p.name?.[0]}</div>}
              <button type="button" onClick={() => fileRef.current?.click()} className="absolute bottom-0 right-0 rounded-full bg-brand-700 p-2 text-white shadow" aria-label="Change photo"><Camera className="h-4 w-4" /></button>
              <input ref={fileRef} type="file" accept=".png,.jpg,.jpeg,.webp" className="hidden" onChange={(e) => uploadImage(e.target.files[0]).catch(() => {})} />
            </div>
            <p className="mt-3 text-lg font-semibold">{p.name}</p>
            <p className="text-sm text-slate-500">{p.email}</p>
            {p.cid && <p className="mt-1 flex items-center gap-1 text-xs text-slate-500"><Lock className="h-3 w-3" />CID {p.cid} · verified via {p.identitySource}</p>}
            <div className="mt-3 flex flex-wrap justify-center gap-1">{(p.roles || []).map((r) => <Badge key={r} tone="blue">{ROLE_LABELS[r] || r}</Badge>)}</div>
            {!!p.specialisations?.length && <div className="mt-3"><p className="text-xs font-medium uppercase text-slate-500">Areas of specialisation</p><div className="mt-1 flex flex-wrap justify-center gap-1">{p.specialisations.map((s) => <Badge key={s.id}>{s.label}</Badge>)}</div></div>}
          </div>
        </Card>
        <Card title="Profile details" className="lg:col-span-2">
          <div className="space-y-4">
            <Grid cols={2}>
              {p.isBhutanese && <Input label="Name" value={p.name} readOnly hint={lockNote('name') || 'Retrieved from DCRC / NDI'} />}
              {FIELDS.filter(([, , only]) => !(only === 'nonBt' && p.isBhutanese)).map(([k, l]) => (
                <Input key={k} label={l} value={p[k] || ''} readOnly={locked.has(k)} onChange={set(k)} hint={lockNote(k) || (k === 'orcid' ? 'Format 0000-0000-0000-0000' : undefined)} />
              ))}
              <Select label="Highest qualification" value={p.highestQualification || ''} onChange={set('highestQualification')} options={quals.map((q) => ({ value: q.label, label: q.label }))} />
              {locked.has('country') ? <Input label="Country" value={p.country || ''} readOnly hint={lockNote('country')} /> : <Select label="Country" value={p.country || ''} onChange={set('country')} options={countries.map((c) => ({ value: c.label, label: c.label }))} />}
              <PhoneInput code={p.contactCountryCode} number={p.contactNumber} onChange={({ code, number }) => setP({ ...p, contactCountryCode: code, contactNumber: number })} />
            </Grid>
            <div className="rounded-md border border-slate-200 p-3">
              <Checkbox label="Public profile – show my profile and publications on the public portal" checked={!!p.isPublicProfile} onChange={(e) => setP({ ...p, isPublicProfile: e.target.checked })} />
              <p className="ml-6 mt-1 text-xs text-slate-500">A private profile is not accessible to public users.</p>
            </div>
            <p className="text-xs text-slate-500">Every change is recorded in the audit trail.</p>
            <div className="flex justify-end"><Button loading={busy} onClick={save}>Save profile</Button></div>
          </div>
        </Card>
      </div>
    </div>
  );
}
