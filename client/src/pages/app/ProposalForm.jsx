import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Plus, Save, Search, Send, Trash2 } from 'lucide-react';
import { api, download } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useMaster } from '../../lib/hooks';
import {
  Badge, Button, Card, Checkbox, ErrorBox, Field, FileList, FilePicker, Grid, Input, MultiSelect, Notice, PageHeader, PhoneInput,
  Section, Select, Spinner, StatusBadge, Textarea, YesNo, useAction, useToast,
} from '../../components/ui';

export const FORM3_DECLARATION = 'I certify that the use of animals in this project will conform to the general principles of the code of practice for the care and use of animals for scientific purposes. I accept responsibility for the conduct of all procedures detailed in this application and for the supervision of all personnel delegated to perform any such procedures.';
export const INVOLVEMENT = [{ id: 'NATIVE', label: 'Native species' }, { id: 'IMPORTED', label: 'Imported species' }, { id: 'PROTECTED', label: 'Protected species' }];
export const FILE_KINDS = { PROPOSAL: 'Proposal document', HUMAN_CLEARANCE: 'Human research ethical clearance', MTA: 'Signed Material Transfer Agreement', AUTHORITY_APPROVAL: 'Approval from relevant authorities', REVISED_BY_COMMITTEE: 'Revised / annotated by committee' };
const EDITABLE = ['DRAFT', 'RETURNED', 'REVISION_REQUIRED'];
const SUBMIT_ACTIONS = ['SUBMIT', 'RESUBMIT', 'RESUBMIT_LRTC', 'RESUBMIT_LRAC'];
const pctOk = (v) => Number(v) > 0 && Number(v) <= 100;
const dateIn = (d) => (d ? String(d).slice(0, 10) : '');

function emptyForm(user) {
  return {
    type: 'INTERNAL', title: '', periodFrom: '', periodTo: '', thematicAreaIds: [],
    researcher: { cid: user?.cid || '', name: user?.name || '', agency: user?.agency || user?.affiliation || '', designation: user?.designation || '', contactCountryCode: user?.contactCountryCode || (user?.isBhutanese ? '+975' : ''), contactNumber: user?.contactNumber || '', email: user?.email || '', timeEffort: '' },
    coResearchers: [], funding: [], ethicalClearance: false, ethicsTypes: [], form3: null, materialTransfer: false,
    aiUsed: false, aiPercent: '', aiCategoryId: '', aiDeclaration: false,
  };
}
const emptyForm3 = () => ({ speciesInvolvement: [], authorityApproval: null, locations: [{ dzongkhagId: '', gewogId: '', villageId: '' }], significance: '', species: [], otherSpecies: '', otherSpeciesNumber: '', housing: '', source: '', previousResearch: null, previousResearchDetails: '', declaration: false });

// mirrors the server PR_COMPLETE guard so the researcher sees issues before submitting
function validate(f, kinds) {
  const errs = [];
  if (!f.title.trim()) errs.push('Research title is required');
  if (!f.periodFrom || !f.periodTo) errs.push('Research period is required');
  else if (f.periodTo <= f.periodFrom) errs.push('Research period "To" must be later than "From"');
  if (!f.thematicAreaIds.length) errs.push('Select at least one thematic area');
  const r = f.researcher;
  if (!r.name || !r.email || !r.contactNumber) errs.push('Researcher name, email and contact number are required');
  if (!pctOk(r.timeEffort)) errs.push('Researcher time allocation must be between 1 and 100%');
  f.coResearchers.forEach((c, i) => { if (!c.name || !c.email || !c.contactNumber || !pctOk(c.timeAllocation)) errs.push(`Complete co-researcher #${i + 1} (name, time 1–100%, email, contact)`); });
  f.funding.forEach((x, i) => { if (Number(x.amount) < 0) errs.push(`Funding row #${i + 1}: amount cannot be negative`); });
  if (!kinds.has('PROPOSAL')) errs.push('Upload the proposal document');
  if (f.ethicalClearance) {
    if (!f.ethicsTypes.length) errs.push('Select the ethical clearance type (animal / human)');
    if (f.ethicsTypes.includes('ANIMAL')) {
      const t = f.form3 || {};
      if (!t.speciesInvolvement?.length) errs.push('Form 3: indicate native / imported / protected species');
      if (t.speciesInvolvement?.some((s) => s !== 'NATIVE') && !kinds.has('AUTHORITY_APPROVAL')) errs.push('Form 3: attach approval from relevant authorities (imported/protected species)');
      if (!t.locations?.length || t.locations.some((l) => !l.dzongkhagId || !l.gewogId || !l.villageId)) errs.push('Form 3: complete every research location (Dzongkhag, Gewog, Village)');
      if (!t.significance?.trim()) errs.push('Form 3: significance of the research is required');
      if (!t.species?.length) errs.push('Form 3: select the species of animal to be used');
      if (t.species?.some((s) => !(Number(s.number) > 0))) errs.push('Form 3: number of animals must be greater than 0 for each species');
      if (t.previousResearch == null) errs.push('Form 3: answer whether animals were subject of previous research');
      if (t.previousResearch === true && !t.previousResearchDetails?.trim()) errs.push('Form 3: give details of previous research');
      if (!t.declaration) errs.push('Form 3: tick the researcher declaration');
    }
    if (f.ethicsTypes.includes('HUMAN') && !kinds.has('HUMAN_CLEARANCE')) errs.push('Upload the human research ethical clearance');
  }
  if (f.materialTransfer && !kinds.has('MTA')) errs.push('Attach the signed Material Transfer Agreement');
  if (f.aiUsed) {
    if (!f.aiCategoryId) errs.push('Select the category of AI used');
    if (!pctOk(f.aiPercent)) errs.push('AI percentage must be between 1 and 100');
    if (!f.aiDeclaration) errs.push('Tick the AI usage declaration');
  }
  return errs;
}

function LocationRow({ loc, onChange, onRemove, canRemove }) {
  const dz = useMaster('DZONGKHAG');
  const gewogs = useMaster('GEWOG', loc.dzongkhagId ? Number(loc.dzongkhagId) : null);
  const villages = useMaster('VILLAGE', loc.gewogId ? Number(loc.gewogId) : null);
  return (
    <div className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_1fr_auto]">
      <Select label="Dzongkhag" required value={loc.dzongkhagId} onChange={(e) => onChange({ dzongkhagId: e.target.value, gewogId: '', villageId: '' })} options={dz} />
      <Select label="Gewog" required value={loc.gewogId} disabled={!loc.dzongkhagId} onChange={(e) => onChange({ ...loc, gewogId: e.target.value, villageId: '' })} options={gewogs} />
      <Select label="Village" required value={loc.villageId} disabled={!loc.gewogId} onChange={(e) => onChange({ ...loc, villageId: e.target.value })} options={villages} />
      <Button variant="ghost" icon={Trash2} disabled={!canRemove} onClick={onRemove} aria-label="Remove location" />
    </div>
  );
}

export default function ProposalForm() {
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const [form, setForm] = useState(() => emptyForm(user));
  const [proposal, setProposal] = useState(null); // server record (code, status, files, actions, version)
  const [loading, setLoading] = useState(!!id);
  const [loadErr, setLoadErr] = useState(null);
  const [errors, setErrors] = useState([]);
  const [run, busy] = useAction();
  const [cidBusy, setCidBusy] = useState(false);

  const areas = useMaster('CATEGORY');
  const fundingTypes = useMaster('FUNDING_TYPE');
  const currencies = useMaster('CURRENCY');
  const aiCats = useMaster('AI_CATEGORY');
  const species = useMaster('SPECIES');
  const codes = useMaster('COUNTRY_CODE');
  const codeList = codes.length ? codes.map((c) => c.label) : undefined;

  const load = async (pid) => {
    const p = await api.get(`/proposals/${pid}`);
    setProposal(p);
    return p;
  };

  useEffect(() => {
    if (!id) return;
    (async () => {
      try {
        const p = await load(id);
        setForm({
          type: p.type, title: p.title === 'Untitled proposal' ? '' : p.title, periodFrom: dateIn(p.periodFrom), periodTo: dateIn(p.periodTo), thematicAreaIds: p.thematicAreaIds || [],
          researcher: { ...emptyForm(user).researcher, ...(p.researcher || {}) }, coResearchers: p.coResearchers || [],
          funding: (p.funding || []).map((x) => ({ ...x, fundingTypeId: x.fundingTypeId ?? '', currencyId: x.currencyId ?? '' })),
          ethicalClearance: p.ethicalClearance, ethicsTypes: p.ethicsTypes || [], form3: p.form3 ? { ...emptyForm3(), ...p.form3 } : null,
          materialTransfer: p.materialTransfer, aiUsed: p.aiUsed, aiPercent: p.aiPercent ?? '', aiCategoryId: p.aiCategoryId ?? '', aiDeclaration: p.aiDeclaration,
        });
      } catch (e) { setLoadErr(e); } finally { setLoading(false); }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const setR = (patch) => setForm((f) => ({ ...f, researcher: { ...f.researcher, ...patch } }));
  const setF3 = (patch) => setForm((f) => ({ ...f, form3: { ...(f.form3 || emptyForm3()), ...patch } }));
  const f3 = form.form3 || emptyForm3();

  const totalFunding = useMemo(() => form.funding.reduce((s, x) => s + (Number(x.amount) || 0), 0), [form.funding]);
  const files = proposal?.files || [];
  const kinds = useMemo(() => new Set(files.map((x) => x.kind)), [files]);
  const donorId = fundingTypes.find((t) => /donor|doner/i.test(t.label))?.id;
  const editable = !proposal || (proposal.access === 'owner' && EDITABLE.includes(proposal.status));

  const payload = () => ({
    ...form,
    form3: form.ethicalClearance && form.ethicsTypes.includes('ANIMAL') ? f3 : null,
    funding: form.funding.map((x) => ({ ...x, donorName: Number(x.fundingTypeId) === donorId ? x.donorName : null })),
  });

  const save = async () => {
    if (form.periodFrom && form.periodTo && form.periodTo <= form.periodFrom) throw new Error('Research period "To" must be later than "From"');
    if (proposal) { await api.put(`/proposals/${proposal.id}`, payload()); return load(proposal.id); }
    const r = await api.post('/proposals', payload());
    const p = await load(r.id);
    toast(`Draft saved – Proposal ID ${r.code}`);
    window.history.replaceState(null, '', `/app/proposals/${r.id}/edit`);
    return p;
  };

  const ensureSaved = async () => proposal || save();

  const upload = async (kind, fileList) => {
    if (!fileList.length) return;
    await run(async () => {
      const p = await ensureSaved();
      const fd = new FormData();
      fileList.forEach((f) => fd.append('files', f));
      fd.append('kind', kind);
      await api.upload(`/proposals/${p.id}/files`, fd);
      await load(p.id);
    }, 'File uploaded');
  };
  const removeFile = (f) => run(async () => { await api.del(`/proposals/${proposal.id}/files/${f.id}`); await load(proposal.id); }, 'File removed');
  const dl = (f) => download(`/proposals/${proposal.id}/files/${f.id}/download`, f.originalName).catch((e) => toast(e.message, 'error'));

  const onSaveDraft = () => run(save, proposal ? 'Draft saved' : null).catch(() => {});
  const onSubmit = async () => {
    const errs = validate(form, kinds);
    setErrors(errs);
    if (errs.length) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    try {
      await run(async () => {
        const p = await save();
        const a = p.actions.find((x) => SUBMIT_ACTIONS.includes(x.action));
        if (!a) throw new Error('This proposal cannot be submitted at its current stage');
        await api.post(`/proposals/${p.id}/actions/${a.action}`, { data: {} });
        nav(`/app/proposals/${p.id}`);
      }, 'Proposal submitted – the Member Secretary has been notified');
    } catch { /* toast shown */ }
  };

  const lookupCid = async () => {
    setCidBusy(true);
    try {
      const r = await api.get(`/auth/lookup/cid/${form.researcher.cid}`);
      if (!r.found) { toast('CID not found', 'error'); return; }
      setR({ name: r.citizen.name, ...(r.employee ? { agency: r.employee.agency, designation: r.employee.designation } : {}) });
    } catch (e) { toast(e.message, 'error'); } finally { setCidBusy(false); }
  };

  const filesOf = (kind) => files.filter((x) => x.kind === kind).map((x) => ({ ...x, badge: `v${x.version}` }));
  const removable = (f) => editable && f.version === proposal?.version && f.kind !== 'REVISED_BY_COMMITTEE';
  const FileBlock = ({ kind, label, required, hint }) => (
    <div className="space-y-2">
      <FilePicker label={label} required={required} hint={hint} multiple={kind === 'PROPOSAL'} accept={kind === 'PROPOSAL' ? '.doc,.docx,.odt' : '.pdf,.doc,.docx,.jpg,.png'} disabled={!editable || busy} onFiles={(fl) => upload(kind, fl)} />
      <FileList files={filesOf(kind)} onDownload={dl} onRemove={editable ? (f) => (removable(f) ? removeFile(f) : toast('Files from earlier versions are retained for the record', 'error')) : undefined} empty="No file uploaded yet" />
    </div>
  );

  if (loading) return <Spinner />;
  if (loadErr) return <ErrorBox error={loadErr} />;

  const revisionComments = (proposal?.history || []).filter((h) => h.remarks && ['REJECT_SCREENING', 'RECOMMEND_REVISION', 'NOT_ENDORSE', 'COMMITTEE_NOTES', 'ADD_REMARKS'].includes(h.action)).slice(-4);

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        back={proposal ? `/app/proposals/${proposal.id}` : '/app/proposals'}
        title={proposal ? `Edit proposal ${proposal.code}` : 'New research proposal'}
        subtitle={proposal ? <span className="flex flex-wrap items-center gap-2">Version {proposal.version} <StatusBadge code={proposal.status} label={proposal.statusLabel} /></span> : 'The Proposal ID is generated when you first save the draft.'}
      />
      {!editable && <Notice tone="amber">This proposal can no longer be edited at its current stage.</Notice>}
      {revisionComments.length > 0 && (
        <Card title="Comments to address" className="mb-4">
          <ul className="space-y-2 text-sm">{revisionComments.map((h) => <li key={h.id} className="rounded bg-amber-50 px-3 py-2"><p className="whitespace-pre-line">{h.remarks}</p><p className="mt-1 text-xs text-slate-500">{h.actor} · {new Date(h.at).toLocaleString('en-GB')}</p></li>)}</ul>
          {filesOf('REVISED_BY_COMMITTEE').length > 0 && <div className="mt-3"><p className="mb-1 text-xs font-medium uppercase text-slate-500">Proposal annotated by the committee</p><FileList files={filesOf('REVISED_BY_COMMITTEE')} onDownload={dl} /></div>}
        </Card>
      )}
      {errors.length > 0 && (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <p className="mb-1 font-medium">Please complete the following before submitting:</p>
          <ul className="list-disc space-y-0.5 pl-5">{errors.map((e) => <li key={e}>{e}</li>)}</ul>
        </div>
      )}

      <fieldset disabled={!editable} className="space-y-6">
        <Card>
          <div className="space-y-6">
            <Section title="Proposal">
              <Grid cols={2}>
                {proposal && <Input label="Proposal ID" value={proposal.code} readOnly />}
                <Select label="Proposal type" required value={form.type} onChange={(e) => set({ type: e.target.value })} placeholder={false}
                  options={[{ value: 'INTERNAL', label: 'Internal (National) – approved by Chairperson, LRTC' }, { value: 'EXTERNAL', label: 'External (International) – approved by Chairperson, LRAC' }]} />
              </Grid>
              <Input label="Research title" required value={form.title} onChange={(e) => set({ title: e.target.value })} />
              <Grid cols={3}>
                <Input label="Research period – from" type="date" required value={form.periodFrom} onChange={(e) => set({ periodFrom: e.target.value })} />
                <Input label="Research period – to" type="date" required min={form.periodFrom || undefined} value={form.periodTo} onChange={(e) => set({ periodTo: e.target.value })} error={form.periodFrom && form.periodTo && form.periodTo <= form.periodFrom ? 'Must be later than the From date' : undefined} />
                <MultiSelect label="Thematic area / category" required options={areas} value={form.thematicAreaIds} onChange={(v) => set({ thematicAreaIds: v })} hint="Used to route the proposal to committee members by specialisation" />
              </Grid>
              <FileBlock kind="PROPOSAL" label="Proposal document (full technical proposal)" required hint="Microsoft Word / OpenOffice; more than one file allowed" />
            </Section>

            <Section title="Researcher details">
              <Grid cols={3}>
                <div className="flex items-end gap-2">
                  <Input label="CID" className="flex-1" inputMode="numeric" maxLength={11} value={form.researcher.cid || ''} onChange={(e) => setR({ cid: e.target.value.replace(/\D/g, '') })} />
                  <Button variant="secondary" icon={Search} loading={cidBusy} disabled={(form.researcher.cid || '').length !== 11} onClick={lookupCid}>Fetch</Button>
                </div>
                <Input label="Name" required value={form.researcher.name || ''} onChange={(e) => setR({ name: e.target.value })} hint="Retrieved from NDI / ZESt where available" />
                <Input label="Agency" required value={form.researcher.agency || ''} onChange={(e) => setR({ agency: e.target.value })} />
                <Input label="Designation" required value={form.researcher.designation || ''} onChange={(e) => setR({ designation: e.target.value })} />
                <Input label="Email" type="email" required value={form.researcher.email || ''} onChange={(e) => setR({ email: e.target.value })} />
                <Input label="Time (% effort) allocated" type="number" min={1} max={100} required value={form.researcher.timeEffort ?? ''} onChange={(e) => setR({ timeEffort: e.target.value })} error={form.researcher.timeEffort !== '' && !pctOk(form.researcher.timeEffort) ? 'Between 1 and 100' : undefined} />
              </Grid>
              <div className="max-w-md"><PhoneInput required codes={codeList} code={form.researcher.contactCountryCode} number={form.researcher.contactNumber} onChange={({ code, number }) => setR({ contactCountryCode: code, contactNumber: number })} /></div>
            </Section>

            <Section title="Co-researchers">
              {form.coResearchers.map((c, i) => {
                const upd = (patch) => set({ coResearchers: form.coResearchers.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
                return (
                  <div key={i} className="rounded-md border border-slate-200 p-3">
                    <div className="mb-2 flex items-center justify-between"><span className="text-xs font-semibold text-slate-500">Co-researcher #{i + 1}</span><Button size="sm" variant="ghost" icon={Trash2} onClick={() => set({ coResearchers: form.coResearchers.filter((_, j) => j !== i) })}>Remove</Button></div>
                    <Grid cols={2}>
                      <Input label="Name" required value={c.name || ''} onChange={(e) => upd({ name: e.target.value })} />
                      <Input label="Time allocation (%)" type="number" min={1} max={100} required value={c.timeAllocation ?? ''} onChange={(e) => upd({ timeAllocation: e.target.value })} />
                      <Input label="Email" type="email" required value={c.email || ''} onChange={(e) => upd({ email: e.target.value })} />
                      <PhoneInput label="Contact" required codes={codeList} code={c.contactCountryCode} number={c.contactNumber} onChange={({ code, number }) => upd({ contactCountryCode: code, contactNumber: number })} />
                    </Grid>
                  </div>
                );
              })}
              <Button variant="secondary" size="sm" icon={Plus} onClick={() => set({ coResearchers: [...form.coResearchers, { name: '', timeAllocation: '', email: '', contactCountryCode: '+975', contactNumber: '' }] })}>Add co-researcher</Button>
            </Section>

            <Section title="Funding">
              {form.funding.map((x, i) => {
                const upd = (patch) => set({ funding: form.funding.map((y, j) => (j === i ? { ...y, ...patch } : y)) });
                return (
                  <div key={i} className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_8rem_10rem_auto]">
                    <Select label="Funding type" value={x.fundingTypeId} onChange={(e) => upd({ fundingTypeId: e.target.value })} options={fundingTypes} />
                    {Number(x.fundingTypeId) === donorId ? <Input label="Donor (specify)" value={x.donorName || ''} onChange={(e) => upd({ donorName: e.target.value })} /> : <div className="hidden sm:block" />}
                    <Select label="Currency" value={x.currencyId} onChange={(e) => upd({ currencyId: e.target.value })} options={currencies} />
                    <Input label="Amount" type="number" min={0} value={x.amount ?? ''} onChange={(e) => upd({ amount: e.target.value })} error={Number(x.amount) < 0 ? 'Cannot be negative' : undefined} />
                    <Button variant="ghost" icon={Trash2} onClick={() => set({ funding: form.funding.filter((_, j) => j !== i) })} aria-label="Remove funding row" />
                  </div>
                );
              })}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Button variant="secondary" size="sm" icon={Plus} onClick={() => set({ funding: [...form.funding, { fundingTypeId: '', donorName: '', currencyId: currencies[0]?.id ?? '', amount: '' }] })}>Add funding source</Button>
                <p className="text-sm">Total funding: <span className="font-semibold">{totalFunding.toLocaleString()}</span></p>
              </div>
            </Section>

            <Section title="Compliance declaration">
              <Grid cols={2}>
                <YesNo label="Ethical clearance required?" value={form.ethicalClearance} onChange={(v) => set({ ethicalClearance: v, ...(v ? {} : { ethicsTypes: [] }) })} />
                {form.ethicalClearance && (
                  <Field label="Ethical clearance type" required group>
                    <div className="flex gap-4 pt-1">
                      {[['ANIMAL', 'Animal research'], ['HUMAN', 'Human research']].map(([k, l]) => (
                        <Checkbox key={k} label={l} checked={form.ethicsTypes.includes(k)} onChange={(e) => {
                          const types = e.target.checked ? [...form.ethicsTypes, k] : form.ethicsTypes.filter((t) => t !== k);
                          set({ ethicsTypes: types, ...(k === 'ANIMAL' && e.target.checked && !form.form3 ? { form3: emptyForm3() } : {}) });
                        }} />
                      ))}
                    </div>
                  </Field>
                )}
              </Grid>
              {form.ethicalClearance && form.ethicsTypes.includes('HUMAN') && <FileBlock kind="HUMAN_CLEARANCE" label="Human research ethical clearance (Medical board)" required />}

              {form.ethicalClearance && form.ethicsTypes.includes('ANIMAL') && (
                <div className="space-y-4 rounded-lg border border-brand-200 bg-brand-50/40 p-4">
                  <div><h4 className="font-semibold text-brand-700">LRED Form 3: Animal Research Ethics Application</h4><p className="text-xs text-slate-500">A. Completed by the researcher</p></div>
                  <MultiSelect label="Does the project involve native, imported or protected species?" required options={INVOLVEMENT} value={f3.speciesInvolvement} onChange={(v) => setF3({ speciesInvolvement: v })} />
                  <YesNo label="Have you obtained approval from the relevant authorities?" required value={f3.authorityApproval} onChange={(v) => setF3({ authorityApproval: v })} />
                  {(f3.authorityApproval || f3.speciesInvolvement.some((s) => s !== 'NATIVE')) && (
                    <FileBlock kind="AUTHORITY_APPROVAL" label="Approval document" required={f3.speciesInvolvement.some((s) => s !== 'NATIVE')} hint="Mandatory where protected or imported species are involved" />
                  )}
                  <Field label="Locations at which research using animals will be conducted" required group>
                    <div className="space-y-3">
                      {f3.locations.map((l, i) => (
                        <LocationRow key={i} loc={l} canRemove={f3.locations.length > 1}
                          onChange={(loc) => setF3({ locations: f3.locations.map((x, j) => (j === i ? loc : x)) })}
                          onRemove={() => setF3({ locations: f3.locations.filter((_, j) => j !== i) })} />
                      ))}
                      <Button size="sm" variant="secondary" icon={Plus} onClick={() => setF3({ locations: [...f3.locations, { dzongkhagId: '', gewogId: '', villageId: '' }] })}>Add location</Button>
                    </div>
                  </Field>
                  <Textarea label="Significance of the research justifying the use of animals" required value={f3.significance} onChange={(e) => setF3({ significance: e.target.value })} />
                  <MultiSelect label="Species of animal to be used" required options={species} value={f3.species.filter((s) => s.speciesId).map((s) => Number(s.speciesId))}
                    onChange={(ids) => setF3({ species: [...ids.map((sid) => f3.species.find((s) => Number(s.speciesId) === sid) || { speciesId: sid, label: species.find((x) => x.id === sid)?.label, number: '' }), ...f3.species.filter((s) => !s.speciesId)] })} />
                  <Grid cols={2}>
                    <Input label="Other species (specify)" value={f3.otherSpecies} onChange={(e) => {
                      const other = e.target.value;
                      const rest = f3.species.filter((s) => s.speciesId);
                      setF3({ otherSpecies: other, species: other.trim() ? [...rest, { speciesId: null, label: other.trim(), number: f3.otherSpeciesNumber }] : rest });
                    }} />
                  </Grid>
                  {f3.species.length > 0 && (
                    <Field label="Number of animals required (per species)" required group>
                      <div className="grid gap-2 sm:grid-cols-3">
                        {f3.species.map((s, i) => (
                          <Input key={`${s.speciesId}-${s.label}`} label={s.label} type="number" min={1} value={s.number ?? ''} onChange={(e) => setF3({ species: f3.species.map((x, j) => (j === i ? { ...x, number: e.target.value } : x)), ...(!s.speciesId ? { otherSpeciesNumber: e.target.value } : {}) })} />
                        ))}
                      </div>
                    </Field>
                  )}
                  <Grid cols={2}>
                    <Input label="Where will animals be housed?" hint="If applicable" value={f3.housing} onChange={(e) => setF3({ housing: e.target.value })} />
                    <Input label="Where will you get the animals from?" hint="If applicable" value={f3.source} onChange={(e) => setF3({ source: e.target.value })} />
                  </Grid>
                  <YesNo label="Does this project involve the use of any animals that have been the subject of previous research?" required value={f3.previousResearch} onChange={(v) => setF3({ previousResearch: v })} />
                  {f3.previousResearch === true && <Textarea label="Details of previous research" required value={f3.previousResearchDetails} onChange={(e) => setF3({ previousResearchDetails: e.target.value })} />}
                  <div className="glass rounded-xl p-3"><Checkbox checked={!!f3.declaration} onChange={(e) => setF3({ declaration: e.target.checked })} label={<><span className="font-medium">Declaration by the researcher *</span><br />{FORM3_DECLARATION}</>} /></div>
                </div>
              )}

              <YesNo label="Is material transfer involved?" required value={form.materialTransfer} onChange={(v) => set({ materialTransfer: v })} />
              {form.materialTransfer && <FileBlock kind="MTA" label="Signed Material Transfer Agreement (MTA)" required hint="Mandatory where material transfer is involved (NBC)" />}

              <YesNo label="Was Artificial Intelligence (AI) used in preparing this proposal?" required value={form.aiUsed} onChange={(v) => set({ aiUsed: v })} />
              {form.aiUsed && (
                <div className="space-y-3 rounded-md border border-slate-200 p-3">
                  <Grid cols={2}>
                    <Select label="Category of AI used" required value={form.aiCategoryId} onChange={(e) => set({ aiCategoryId: e.target.value })} options={aiCats} />
                    <Input label="Percentage of AI used" type="number" min={1} max={100} required value={form.aiPercent} onChange={(e) => set({ aiPercent: e.target.value })} error={form.aiPercent !== '' && !pctOk(form.aiPercent) ? 'Between 1 and 100' : undefined} />
                  </Grid>
                  <Checkbox checked={form.aiDeclaration} onChange={(e) => set({ aiDeclaration: e.target.checked })} label="I declare the use of Artificial Intelligence in this proposal as specified above." />
                </div>
              )}
            </Section>
          </div>
        </Card>
      </fieldset>

      {editable && (
        <div className="sticky bottom-0 z-10 mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50/95 py-3 backdrop-blur">
          {proposal && <Badge>{proposal.code}</Badge>}
          <Button variant="secondary" icon={Save} loading={busy} onClick={onSaveDraft}>Save as draft</Button>
          <Button variant="success" icon={Send} loading={busy} onClick={onSubmit}>{proposal && proposal.status !== 'DRAFT' ? 'Resubmit proposal' : 'Submit proposal'}</Button>
        </div>
      )}
    </div>
  );
}
