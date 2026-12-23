import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Mail, Plus, Save, Search, Smartphone, Trash2 } from 'lucide-react';
import { api, download, session } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useMaster } from '../../lib/hooks';
import { useSite } from '../../lib/site';
import { fmtSize } from '../../lib/format';
import {
  Button, Card, Checkbox, DL, ErrorBox, FileList, FilePicker, Grid, Input, MultiSelect, Notice, PageHeader, Section, Select, Spinner, TagInput, Textarea, YesNo, cx, useToast,
} from '../../components/ui';
import { IdentityFields } from '../../components/workflow';
import { NdiPanel } from '../auth/Login';

const STEPS = ['Author details', 'Manuscript details', 'Upload files', 'Metadata', 'Review & submit'];
const WORD = ['.doc', '.docx', '.odt'];
const ext = (n) => (n.match(/\.[^.]+$/)?.[0] || '').toLowerCase();

function Stepper({ step, onGo, maxReached }) {
  return (
    <ol className="mb-6 grid grid-cols-5 gap-1 text-xs sm:text-sm">
      {STEPS.map((s, i) => {
        const n = i + 1;
        const state = n === step ? 'current' : n < step ? 'done' : 'todo';
        return (
          <li key={s}>
            <button type="button" disabled={n > maxReached} onClick={() => onGo(n)} className={cx('flex w-full flex-col items-center gap-1 border-t-4 pt-2 text-center', state === 'current' ? 'border-brand-600 font-semibold text-brand-700' : state === 'done' ? 'border-emerald-500 text-emerald-700' : 'border-slate-200 text-slate-400')}>
              <span className="hidden sm:inline">{n}. {s}</span><span className="sm:hidden">{n}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

// guest verification: email OTP (optionally after NDI identity verification)
function GuestVerify({ onVerified }) {
  const [method, setMethod] = useState(null);
  const [ndi, setNdi] = useState(null);
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState(null);
  const [code, setCode] = useState('');
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const auth = useAuth();

  const request = async (e) => {
    e?.preventDefault(); setErr(null); setBusy(true);
    try { setOtp(await api.post('/auth/otp/request', { email })); } catch (x) { setErr(x); } finally { setBusy(false); }
  };
  const verify = async (e) => {
    e.preventDefault(); setErr(null); setBusy(true);
    try {
      const r = await api.post('/auth/otp/verify', { email, code, ndiToken: ndi?.guestToken });
      session.guestToken = r.guestToken;
      onVerified({ email: email.toLowerCase(), identity: ndi?.identity });
    } catch (x) { setErr(x); } finally { setBusy(false); }
  };

  if (!method) return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">Before uploading, please verify your identity. Bhutanese authors can use Bhutan NDI; all authors verify their email address with a one-time code.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <button type="button" onClick={() => setMethod('ndi')} className="rounded-lg border-2 border-slate-200 p-4 text-left hover:border-brand-400">
          <Smartphone className="mb-2 h-6 w-6 text-brand-600" /><p className="font-semibold">Verify with Bhutan NDI</p><p className="text-sm text-slate-500">For Bhutanese citizens – your details are retrieved automatically.</p>
        </button>
        <button type="button" onClick={() => setMethod('email')} className="rounded-lg border-2 border-slate-200 p-4 text-left hover:border-brand-400">
          <Mail className="mb-2 h-6 w-6 text-brand-600" /><p className="font-semibold">Verify with email</p><p className="text-sm text-slate-500">For all authors – we send a code to your email.</p>
        </button>
      </div>
      <p className="text-sm text-slate-500">Already have an account? <Link to="/login?next=/submit" className="text-brand-600 hover:underline">Sign in</Link></p>
    </div>
  );

  if (method === 'ndi' && !ndi) return (
    <div className="space-y-3">
      <NdiPanel purpose="verify your identity" ndiPurpose="ekyc" onVerified={(s) => { if (s.token) auth.signIn(s); else setNdi(s); }} />
      <button type="button" className="text-sm text-slate-500 hover:underline" onClick={() => setMethod(null)}>← Choose another method</button>
    </div>
  );

  return (
    <div className="space-y-4">
      {ndi && <Notice tone="green">Identity verified through Bhutan NDI: <strong>{ndi.identity?.name}</strong> (CID {ndi.identity?.cid}). Now verify the email address you will use for correspondence.</Notice>}
      {!otp ? (
        <form onSubmit={request} className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <Input label="Corresponding author email" type="email" required className="flex-1" value={email} onChange={(e) => setEmail(e.target.value)} />
          <Button type="submit" loading={busy}>Send code</Button>
        </form>
      ) : (
        <form onSubmit={verify} className="space-y-3">
          <Notice>A verification code was sent to <strong>{email}</strong>.{otp.devOtp && <span className="block text-xs">Development code: <strong>{otp.devOtp}</strong></span>}</Notice>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <Input label="Verification code" inputMode="numeric" maxLength={6} required className="flex-1" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
            <Button type="submit" loading={busy}>Verify</Button>
          </div>
          <button type="button" className="text-sm text-brand-600 hover:underline" onClick={() => request()}>Resend code</button>
        </form>
      )}
      <ErrorBox error={err} />
      <button type="button" className="text-sm text-slate-500 hover:underline" onClick={() => { setMethod(null); setNdi(null); setOtp(null); }}>← Choose another method</button>
    </div>
  );
}

function ContributorRow({ c, onChange, onRemove, index }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const set = (patch) => onChange({ ...c, ...patch });
  const fetchCid = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await api.get(`/auth/lookup/cid/${c.cid}`);
      if (r.found) set({ name: r.citizen.name, affiliation: r.employee?.agency || c.affiliation, fetched: true });
      else setErr('CID not found');
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <div className="rounded-lg border border-slate-200 p-3">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-sm font-medium text-slate-700">Contributor {index + 1}</p>
        <button type="button" onClick={onRemove} className="text-slate-400 hover:text-red-600" aria-label="Remove contributor"><Trash2 className="h-4 w-4" /></button>
      </div>
      <Grid cols={3}>
        <YesNo label="Bhutanese?" value={c.isBhutanese} onChange={(b) => set({ isBhutanese: b, cid: b ? c.cid : '', fetched: false })} />
        {c.isBhutanese && (
          <div className="flex items-end gap-2">
            <Input label="CID" className="flex-1" inputMode="numeric" maxLength={11} value={c.cid || ''} onChange={(e) => set({ cid: e.target.value.replace(/\D/g, ''), fetched: false })} />
            <Button variant="secondary" icon={Search} loading={busy} disabled={(c.cid || '').length !== 11} onClick={fetchCid}>Fetch</Button>
          </div>
        )}
        <Input label="Name" required value={c.name || ''} readOnly={c.fetched} onChange={(e) => set({ name: e.target.value })} />
        <Input label="Email" type="email" required value={c.email || ''} onChange={(e) => set({ email: e.target.value })} />
        <Input label="Affiliation" value={c.affiliation || ''} onChange={(e) => set({ affiliation: e.target.value })} />
        <Input label="ORCID iD" placeholder="0000-0000-0000-0000" value={c.orcid || ''} onChange={(e) => set({ orcid: e.target.value })} />
      </Grid>
      <div className="mt-2 flex flex-wrap gap-4">
        <Checkbox label="Primary contact / corresponding author" checked={!!c.isCorresponding} onChange={(e) => set({ isCorresponding: e.target.checked })} />
        <Checkbox label="Include in browse list (display on the website)" checked={c.inBrowseList !== false} onChange={(e) => set({ inBrowseList: e.target.checked })} />
      </div>
      {err && <p className="mt-1 text-xs text-red-600">{err}</p>}
    </div>
  );
}

export default function SubmitManuscript() {
  const { journalName } = useSite();
  const auth = useAuth();
  const toast = useToast();
  const [sp, setSp] = useSearchParams();
  const [step, setStep] = useState(1);
  const [maxReached, setMaxReached] = useState(1);
  const [verified, setVerified] = useState(!!session.guestToken);
  const [msId, setMsId] = useState(sp.get('id') ? Number(sp.get('id')) : null);
  const [code, setCode] = useState(null);
  const [author, setAuthor] = useState({});
  const [ms, setMs] = useState({ sectionId: '', categoryIds: [], checklist: [], commentsToEditor: '', title: '', subtitle: '', abstract: '', keywords: [] });
  const [contributors, setContributors] = useState([]);
  const [files, setFiles] = useState([]); // uploaded
  const [pending, setPending] = useState([]); // [{file, fileTypeLabel}]
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(!!msId);
  const [submitted, setSubmitted] = useState(null);

  const sections = useMaster('SECTION');
  const categories = useMaster('CATEGORY');
  const checklist = useMaster('SUBMISSION_CHECKLIST');
  const copyright = useMaster('COPYRIGHT_STATEMENT');
  const coi = useMaster('COI_STATEMENT');
  const fileTypes = useMaster('MANUSCRIPT_FILE_TYPE');
  const declarations = useMemo(() => [...checklist, ...copyright, ...coi], [checklist, copyright, coi]);
  const isUser = !!auth.user;

  // prefill from the logged-in profile
  useEffect(() => {
    if (!auth.user || msId) return;
    const u = auth.user;
    setAuthor((a) => (a.isBhutanese != null ? a : {
      isBhutanese: u.isBhutanese, cid: u.cid, name: u.name, firstName: u.firstName, lastName: u.lastName, country: u.country, agency: u.agency, affiliation: u.affiliation || u.agency,
      academicQualification: u.academicQualification, email: u.email, alternativeEmail: u.alternativeEmail, contactCountryCode: u.contactCountryCode, contactNumber: u.contactNumber,
      orcid: u.orcid, lockedFields: [...(u.lockedFields || []), 'email'], identitySource: u.identitySource,
    }));
  }, [auth.user, msId]);

  // resume a draft
  useEffect(() => {
    if (!msId || (!isUser && !session.guestToken)) { setLoading(false); return; }
    api.get(`/manuscripts/${msId}`).then((d) => {
      if (d.status !== 'DRAFT') { setSubmitted({ code: d.code, id: d.id, already: true }); return; }
      setCode(d.code);
      setAuthor({ ...d.authorInfo, lockedFields: [...(d.authorInfo?.lockedFields || []), 'email'] });
      setMs({ sectionId: d.sectionId || '', categoryIds: d.categoryIds || [], checklist: (d.checklist?.items || []).map(Number), commentsToEditor: d.commentsToEditor || '', title: d.title === 'Untitled manuscript' ? '' : d.title, subtitle: d.subtitle || '', abstract: d.abstract || '', keywords: d.keywords || [] });
      setContributors(d.contributors || []);
      setFiles(d.files.filter((f) => f.purpose === 'SUBMISSION'));
      setVerified(true); setMaxReached(5);
    }).catch((e) => setErr(e)).finally(() => setLoading(false));
  }, [msId, isUser]);

  const setM = (k) => (e) => setMs({ ...ms, [k]: e.target.value });

  const validate = (s) => {
    if (s === 1) {
      const a = author;
      if (a.isBhutanese == null) return 'Select whether you are Bhutanese';
      if (a.isBhutanese && !a.cid) return 'Enter your CID';
      if (!a.name) return 'Enter your name';
      if (!a.isBhutanese && !a.country) return 'Select your country';
      if (!a.email) return 'Email is required';
      if (!a.contactCountryCode || !a.contactNumber) return 'Select a country code and enter your contact number';
      if (a.orcid && !/^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/.test(a.orcid)) return 'ORCID iD must be in the format 0000-0000-0000-0000';
    }
    if (s === 2) {
      if (!ms.sectionId) return 'Select a section';
      if (!ms.categoryIds.length) return 'Select at least one category';
      const missing = declarations.filter((d) => d.meta?.mandatory !== false && !ms.checklist.includes(d.id));
      if (missing.length) return 'Please confirm all mandatory submission requirements and declarations';
    }
    if (s === 3) {
      const all = [...files.map((f) => ({ name: f.originalName, type: f.fileType })), ...pending.map((p) => ({ name: p.file.name, type: p.fileTypeLabel }))];
      if (!all.length) return 'Upload at least one file';
      if (!all.some((f) => (f.type || 'Article Text') === 'Article Text')) return 'Upload the article text';
      const badWord = all.find((f) => (f.type || 'Article Text') === 'Article Text' && !WORD.includes(ext(f.name)));
      if (badWord) return `"${badWord.name}" must be a Microsoft Word or OpenOffice document`;
      if (pending.some((p) => !p.fileTypeLabel)) return 'Select the file type for each file';
    }
    if (s === 4) {
      if (!ms.title.trim()) return 'Enter the title';
      if (!ms.keywords.length) return 'Add at least one keyword';
      if (contributors.some((c) => !c.name || !c.email)) return 'Each contributor needs a name and email';
    }
    return null;
  };

  const payload = () => ({
    title: ms.title || 'Untitled manuscript', subtitle: ms.subtitle, abstract: ms.abstract, sectionId: ms.sectionId || null, categoryIds: ms.categoryIds, keywords: ms.keywords,
    checklist: { items: ms.checklist }, commentsToEditor: ms.commentsToEditor,
    authorInfo: { ...author, country: author.country || (author.isBhutanese ? 'Bhutan' : undefined), lockedFields: (author.lockedFields || []).filter((f) => f !== 'email') },
    contributors: contributors.filter((c) => c.name && c.email),
  });

  const save = async () => {
    let id = msId;
    if (!id) {
      const r = await api.post('/manuscripts', payload());
      id = r.id; setMsId(id); setCode(r.code);
      setSp({ id: String(id) }, { replace: true });
    } else await api.put(`/manuscripts/${id}`, payload());
    if (pending.length) {
      for (const p of pending) {
        const f = new FormData();
        f.append('files', p.file);
        f.append('purpose', 'SUBMISSION');
        f.append('fileTypeLabel', p.fileTypeLabel);
        const typeId = fileTypes.find((t) => t.label === p.fileTypeLabel)?.id;
        if (typeId) f.append('fileTypeId', typeId);
        await api.upload(`/manuscripts/${id}/files`, f);
      }
      setPending([]);
      const d = await api.get(`/manuscripts/${id}`);
      setFiles(d.files.filter((x) => x.purpose === 'SUBMISSION'));
    }
    return id;
  };

  const go = async (n) => {
    setErr(null);
    if (n > step) {
      for (let s = step; s < n; s++) { const v = validate(s); if (v) { setErr(new Error(v)); return; } }
      if (step >= 1 && (step >= 2 || msId)) {
        setBusy(true);
        try { await save(); } catch (x) { setErr(x); setBusy(false); return; }
        setBusy(false);
      }
    }
    setStep(n); setMaxReached((m) => Math.max(m, n));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const saveDraft = async () => {
    setErr(null);
    const v = validate(1);
    if (v) { setErr(new Error(v)); setStep(1); return; }
    setBusy(true);
    try { await save(); toast('Draft saved – you can continue later from this page or your workspace'); } catch (x) { setErr(x); } finally { setBusy(false); }
  };

  const submit = async () => {
    setErr(null);
    for (let s = 1; s <= 4; s++) { const v = validate(s); if (v) { setErr(new Error(v)); setStep(s); return; } }
    setBusy(true);
    try {
      const id = await save();
      await api.post(`/manuscripts/${id}/actions/SUBMIT`);
      setSubmitted({ id, code, email: author.email });
      window.scrollTo({ top: 0 });
    } catch (x) { setErr(x); } finally { setBusy(false); }
  };

  const removeFile = async (f) => {
    try { await api.del(`/manuscripts/${msId}/files/${f.id}`); setFiles(files.filter((x) => x.id !== f.id)); } catch (x) { toast(x.message, 'error'); }
  };

  if (loading) return <Spinner />;

  if (submitted) return (
    <div className="mx-auto max-w-2xl">
      <Card>
        <div className="text-center">
          <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
          <h1 className="mt-2 text-xl font-semibold text-slate-900">{submitted.already ? 'This manuscript has already been submitted' : 'Manuscript submitted successfully'}</h1>
          <p className="mt-2 text-slate-600">Your Manuscript ID is</p>
          <p className="mt-1 text-2xl font-bold tracking-wide text-brand-700">{submitted.code}</p>
        </div>
        <div className="mt-6 space-y-2 text-sm text-slate-600">
          <p>• An acknowledgement has been emailed to {submitted.email ? <strong>{submitted.email}</strong> : 'the corresponding author'}.</p>
          <p>• The Editor-in-Chief will complete initial screening within the published turnaround time. You will be notified by email at every stage.</p>
          <p>• Once your manuscript passes initial screening, an author account is created so you can follow the review and respond to reviewers.</p>
        </div>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          {isUser ? <Link to={`/app/manuscripts/${submitted.id}`} className="rounded-md bg-brand-700 px-4 py-2 text-sm font-medium text-white">View in my workspace</Link>
            : <Link to="/track" className="rounded-md bg-brand-700 px-4 py-2 text-sm font-medium text-white">Track this submission</Link>}
          <Link to="/" className="rounded-md border border-slate-300 px-4 py-2 text-sm">Back to journal</Link>
        </div>
      </Card>
    </div>
  );

  const needsVerify = !isUser && !verified;

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Upload manuscript" subtitle={code ? `Draft ${code}` : `Submit your manuscript to the ${journalName}`}
        actions={!needsVerify && <Button variant="secondary" icon={Save} loading={busy} onClick={saveDraft}>Save as draft</Button>} />
      {needsVerify ? (
        <Card title="Verify your identity"><GuestVerify onVerified={({ email, identity }) => {
          setVerified(true);
          setAuthor(identity ? { isBhutanese: true, cid: identity.cid, name: identity.name, country: 'Bhutan', agency: identity.agency, division: identity.division, academicQualification: identity.academicQualification, email, contactCountryCode: '+975', lockedFields: ['cid', 'name', 'country', 'email', ...(identity.agency ? ['agency', 'academicQualification'] : [])], identitySource: 'NDI' } : { email, lockedFields: ['email'] });
        }} /></Card>
      ) : (
        <>
          <Stepper step={step} onGo={go} maxReached={maxReached} />
          <Card>
            {step === 1 && (
              <Section title="Corresponding author" description="The corresponding author is the single point of contact for this submission.">
                {isUser && <Notice>Details are pre-filled from your profile. Fields retrieved from NDI/DCRC/ZESt cannot be changed.</Notice>}
                <IdentityFields value={author} onChange={setAuthor} showOrcid showAltEmail />
              </Section>
            )}
            {step === 2 && (
              <div className="space-y-6">
                <Section title="Classification">
                  <Grid cols={2}>
                    <Select label="Section" required value={ms.sectionId} onChange={(e) => setMs({ ...ms, sectionId: Number(e.target.value) || '' })} options={sections.map((s) => ({ value: s.id, label: s.label }))} />
                    <MultiSelect label="Category" required hint="Select all that apply" options={categories.map((c) => ({ id: c.id, label: c.label }))} value={ms.categoryIds} onChange={(v) => setMs({ ...ms, categoryIds: v })} />
                  </Grid>
                </Section>
                {[['Submission requirements', checklist, 'All items must be checked before you can submit.'], ['Copyright & privacy', copyright], ['Conflict of interest', coi]].map(([title, items, desc]) => (
                  <Section key={title} title={title} description={desc}>
                    <div className="space-y-2">
                      {items.map((it) => (
                        <Checkbox key={it.id} label={<>{it.label}{it.meta?.mandatory !== false && <span className="text-red-600"> *</span>}</>} checked={ms.checklist.includes(it.id)}
                          onChange={(e) => setMs({ ...ms, checklist: e.target.checked ? [...ms.checklist, it.id] : ms.checklist.filter((x) => x !== it.id) })} />
                      ))}
                    </div>
                  </Section>
                ))}
                <Textarea label="Comments to the Editor (optional)" value={ms.commentsToEditor} onChange={setM('commentsToEditor')} />
              </div>
            )}
            {step === 3 && (
              <Section title="Upload submission" description="Upload the article text in Microsoft Word or OpenOffice format. You may add other files (e.g. data analysis) and select a file type for each.">
                <FileList files={files.map((f) => ({ ...f, badge: f.fileType }))} onDownload={(f) => download(`/manuscripts/${msId}/files/${f.id}/download`, f.originalName)} onRemove={removeFile} empty="No files uploaded yet" />
                {pending.length > 0 && (
                  <ul className="space-y-2">
                    {pending.map((p, i) => (
                      <li key={`${p.file.name}-${i}`} className="flex flex-col gap-2 rounded-md border border-dashed border-brand-200 bg-brand-50/40 p-2 sm:flex-row sm:items-center">
                        <span className="flex-1 truncate text-sm">{p.file.name} <span className="text-xs text-slate-400">({fmtSize(p.file.size)})</span></span>
                        <select aria-label="File type" value={p.fileTypeLabel} onChange={(e) => setPending(pending.map((x, j) => (j === i ? { ...x, fileTypeLabel: e.target.value } : x)))} className="rounded-md border border-slate-300 px-2 py-1 text-sm">
                          <option value="">File type…</option>
                          {fileTypes.map((t) => <option key={t.id} value={t.label}>{t.label}</option>)}
                        </select>
                        <button type="button" className="text-slate-400 hover:text-red-600" onClick={() => setPending(pending.filter((_, j) => j !== i))} aria-label="Remove"><Trash2 className="h-4 w-4" /></button>
                      </li>
                    ))}
                  </ul>
                )}
                <FilePicker multiple accept=".doc,.docx,.odt,.pdf,.xls,.xlsx,.csv,.zip,.png,.jpg,.jpeg" hint="Files are uploaded when you continue or save the draft. Maximum 50 MB per file."
                  onFiles={(fs) => setPending([...pending, ...fs.map((file) => ({ file, fileTypeLabel: WORD.includes(ext(file.name)) && !files.length && !pending.length ? 'Article Text' : '' }))])} />
              </Section>
            )}
            {step === 4 && (
              <div className="space-y-6">
                <Section title="Title & abstract">
                  <Input label="Title" required value={ms.title} onChange={setM('title')} />
                  <Input label="Subtitle" value={ms.subtitle} onChange={setM('subtitle')} />
                  <Textarea label="Abstract" rows={6} value={ms.abstract} onChange={setM('abstract')} />
                </Section>
                <Section title="Contributors / co-authors" description="Add all co-authors. Those included in the browse list are displayed on the website when published.">
                  <div className="space-y-3">
                    {contributors.map((c, i) => (
                      <ContributorRow key={i} index={i} c={c} onChange={(nc) => setContributors(contributors.map((x, j) => (j === i ? nc : x)))} onRemove={() => setContributors(contributors.filter((_, j) => j !== i))} />
                    ))}
                    <Button variant="secondary" icon={Plus} onClick={() => setContributors([...contributors, { isBhutanese: false, inBrowseList: true }])}>Add contributor</Button>
                  </div>
                </Section>
                <Section title="Additional refinement">
                  <TagInput label="Keywords" required value={ms.keywords} onChange={(k) => setMs({ ...ms, keywords: k })} />
                </Section>
              </div>
            )}
            {step === 5 && (
              <div className="space-y-6">
                <Section title="Corresponding author">
                  <DL items={[['Name', author.name], ['Email', author.email], ['Bhutanese', author.isBhutanese ? 'Yes' : 'No'], author.cid && ['CID', author.cid], ['Country', author.country], ['Agency / affiliation', author.agency || author.affiliation], ['Contact', `${author.contactCountryCode || ''} ${author.contactNumber || ''}`], ['ORCID', author.orcid]]} />
                </Section>
                <Section title="Manuscript">
                  <DL items={[['Title', ms.title], ['Subtitle', ms.subtitle], ['Section', sections.find((s) => s.id === ms.sectionId)?.label], ['Categories', categories.filter((c) => ms.categoryIds.includes(c.id)).map((c) => c.label).join(', ')], ['Keywords', ms.keywords.join(', ')], ['Declarations', `${ms.checklist.length} of ${declarations.length} confirmed`]]} />
                  {ms.abstract && <p className="whitespace-pre-line rounded bg-slate-50 p-3 text-sm text-slate-700">{ms.abstract}</p>}
                </Section>
                <Section title={`Contributors (${contributors.length})`}>
                  {contributors.length ? <ul className="text-sm">{contributors.map((c, i) => <li key={i}>{c.name} – {c.email}{c.isCorresponding && ' (primary contact)'}</li>)}</ul> : <p className="text-sm text-slate-400">No co-authors</p>}
                </Section>
                <Section title={`Files (${files.length + pending.length})`}>
                  <FileList files={files.map((f) => ({ ...f, badge: f.fileType }))} onDownload={(f) => download(`/manuscripts/${msId}/files/${f.id}/download`, f.originalName)} />
                </Section>
                <Notice tone="amber">By submitting, you confirm the information is accurate. Your manuscript will undergo double-blind peer review: reviewers will not see your identity, and you will not see theirs.</Notice>
              </div>
            )}
            <div className="mt-6 space-y-3">
              <ErrorBox error={err} />
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
                <Button variant="secondary" disabled={step === 1} onClick={() => go(step - 1)}>Back</Button>
                {step < 5 ? <Button loading={busy} onClick={() => go(step + 1)}>Save & continue</Button> : <Button variant="success" loading={busy} onClick={submit}>Submit manuscript</Button>}
              </div>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
