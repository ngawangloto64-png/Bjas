import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api';
import { useMaster } from '../../lib/hooks';
import { Button, Card, ErrorBox, Field, MultiSelect, Notice, PageHeader, Select } from '../../components/ui';
import { IdentityFields } from '../../components/workflow';
import { NdiPanel } from './Login';

export default function Register() {
  const [role, setRole] = useState('REVIEWER');
  const [identity, setIdentity] = useState({});
  const [spec, setSpec] = useState([]);
  const [qual, setQual] = useState('');
  const [done, setDone] = useState(null);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const [ndi, setNdi] = useState(null); // { verified identity } | { existingAccount: true }

  // eKYC via Bhutan NDI: prefill and lock the verified identity (CID, name + ZESt employment details)
  const onNdiVerified = (s) => {
    if (s.token) { setNdi({ existingAccount: true }); return; }
    const id = s.identity || {};
    const fromZest = ['agency', 'division', 'designation', 'academicQualification'].filter((k) => id[k]);
    setIdentity((cur) => ({
      ...cur, isBhutanese: true, cid: id.cid, name: id.name, country: 'Bhutan',
      agency: id.agency || '', division: id.division, designation: id.designation, academicQualification: id.academicQualification || '',
      contactCountryCode: cur.contactCountryCode || '+975', identitySource: 'NDI', lockedFields: ['cid', 'name', 'country', ...fromZest],
    }));
    setNdi({ identity: id, token: s.guestToken });
  };
  const categories = useMaster('CATEGORY');
  const quals = useMaster('HIGHEST_QUALIFICATION');

  const submit = async (e) => {
    e.preventDefault(); setErr(null);
    if (identity.isBhutanese == null) { setErr(new Error('Select whether you are Bhutanese')); return; }
    if (role === 'REVIEWER' && !spec.length) { setErr(new Error('Select at least one area of specialisation')); return; }
    if (!identity.email) { setErr(new Error('Email is required')); return; }
    setBusy(true);
    try {
      const r = await api.post('/auth/register-request', { ...identity, requestedRole: role, specialisationIds: spec, highestQualification: qual, lockedFields: undefined, ndiToken: ndi?.token });
      setDone(r.message);
    } catch (x) { setErr(x); } finally { setBusy(false); }
  };

  if (done) return (
    <div className="mx-auto max-w-xl">
      <Card title="Request received"><Notice tone="green">{done}</Notice><Link to="/" className="mt-4 inline-block text-sm text-brand-600 hover:underline">Return to the journal home page</Link></Card>
    </div>
  );

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Request a BJAS account" subtitle="Reviewer and author accounts are verified by the Editor-in-Chief before activation" />
      <Card>
        <form onSubmit={submit} className="space-y-5">
          <Field label="I would like to register as" required group>
            <div className="flex gap-4 pt-1 text-sm">
              {[['REVIEWER', 'Reviewer'], ['AUTHOR', 'Author / Researcher']].map(([v, l]) => (
                <label key={v} className="flex items-center gap-1.5"><input type="radio" checked={role === v} onChange={() => setRole(v)} className="h-4 w-4" />{l}</label>
              ))}
            </div>
          </Field>
          {!ndi && (
            <div className="space-y-3 rounded-2xl bg-white/50 p-4 ring-1 ring-slate-900/5">
              <p className="text-center text-sm font-medium text-slate-700">Bhutanese citizens can register instantly with Bhutan NDI</p>
              <NdiPanel label="Register" purpose="register" ndiPurpose="ekyc" onVerified={onNdiVerified} />
              <div className="flex items-center gap-3 pt-1 text-xs font-medium uppercase text-slate-400"><span className="h-px flex-1 bg-slate-300/70" />or fill in your details<span className="h-px flex-1 bg-slate-300/70" /></div>
            </div>
          )}
          {ndi?.existingAccount && (
            <Notice tone="amber">A BJAS account already exists for this Bhutan NDI identity. <Link to="/login" className="font-medium underline">Sign in with Bhutan NDI</Link> instead.</Notice>
          )}
          {ndi?.identity && (
            <Notice tone="green">Verified with Bhutan National Digital Identity (Bhutan NDI): <strong>{ndi.identity.name}</strong> (CID {ndi.identity.cid}). Your verified details are locked; add your email and contact number below.</Notice>
          )}
          {role === 'AUTHOR' && <Notice>Authors do not need to register before submitting – an account is created automatically once your manuscript passes initial screening. You may still request one here.</Notice>}
          <IdentityFields value={identity} onChange={setIdentity} splitName showOrcid />
          {identity.isBhutanese && !ndi?.identity && <Notice>Enter your CID and name. Your details are validated against DCRC and ZESt when the request is verified.</Notice>}
          {identity.isBhutanese != null && (
            <>
              <Select label="Highest qualification" value={qual} onChange={(e) => setQual(e.target.value)} options={quals.map((q) => ({ value: q.label, label: q.label }))} />
              <MultiSelect label="Areas of specialisation" required={role === 'REVIEWER'} hint="Used to match you with manuscripts in your field" options={categories.map((c) => ({ id: c.id, label: c.label }))} value={spec} onChange={setSpec} />
            </>
          )}
          <ErrorBox error={err} />
          <div className="flex items-center justify-between">
            <Link to="/login" className="text-sm text-brand-600 hover:underline">Already have an account? Sign in</Link>
            <Button type="submit" loading={busy}>Submit request</Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
