import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { FileSignature, Pencil, Plus, Trash2 } from 'lucide-react';
import { api, download, openBlob } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useApi, useMaster } from '../../lib/hooks';
import { fmtDate, fmtDateTime } from '../../lib/format';
import {
  Badge, Button, Card, DL, ErrorBox, FileList, FilePicker, LinkButton, Modal, Notice, PageHeader, Section, Select, Spinner,
  StatusBadge, Table, Tabs, Textarea, Timeline, useAction, useToast,
} from '../../components/ui';
import { DueChip, WorkflowActions } from '../../components/workflow';
import { FILE_KINDS, FORM3_DECLARATION, INVOLVEMENT } from './ProposalForm';

const ROLE_NAMES = { CHAIR: 'Chairperson', MS: 'Member Secretary', MEMBER: 'Member' };

/**
 * Committee builder shared by proposal (LRTC/LRAC) and abstract committees.
 * value: [{ userId, role }]. Users come from the given pool roles plus the current user (who may assign themself).
 */
export function CommitteeBuilder({ value, onChange, poolRoles, roles = ['CHAIR', 'MS', 'MEMBER'], categoryIds = [], self }) {
  const [pool, setPool] = useState([]);
  const [pick, setPick] = useState({ userId: '', role: roles.includes('MEMBER') ? 'MEMBER' : roles[0] });
  useEffect(() => {
    let live = true;
    Promise.all(poolRoles.map((r) => api.get('/users/pool', { role: r, categoryIds: categoryIds.join(',') }).catch(() => [])))
      .then((lists) => {
        const map = new Map();
        lists.flat().forEach((u) => { if (!map.has(u.id) || u.matches) map.set(u.id, u); });
        if (self && !map.has(self.id)) map.set(self.id, { id: self.id, name: self.name, email: self.email, agency: self.agency, specialisations: [] });
        if (live) setPool([...map.values()].sort((a, b) => Number(!!b.matches) - Number(!!a.matches) || a.name.localeCompare(b.name)));
      });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [poolRoles.join(','), categoryIds.join(',')]);
  const name = (id) => pool.find((u) => u.id === Number(id))?.name || `User #${id}`;
  const add = () => {
    if (!pick.userId) return;
    if (value.some((m) => Number(m.userId) === Number(pick.userId) && m.role === pick.role)) return;
    if (pick.role === 'CHAIR' && value.some((m) => m.role === 'CHAIR')) return;
    onChange([...value, { userId: Number(pick.userId), role: pick.role }]);
    setPick((p) => ({ ...p, userId: '' }));
  };
  return (
    <div className="space-y-3">
      <div className="grid items-end gap-2 sm:grid-cols-[1fr_11rem_auto]">
        <Select label="Committee member" value={pick.userId} onChange={(e) => setPick({ ...pick, userId: e.target.value })}
          options={pool.map((u) => ({ value: u.id, label: `${u.name}${self?.id === u.id ? ' (me)' : ''}${u.agency ? ` – ${u.agency}` : ''}${u.matches ? ' ★ specialisation match' : ''}` }))} />
        <Select label="Role" placeholder={false} value={pick.role} onChange={(e) => setPick({ ...pick, role: e.target.value })} options={roles.map((r) => ({ value: r, label: ROLE_NAMES[r] }))} />
        <Button variant="secondary" icon={Plus} onClick={add} disabled={!pick.userId}>Add</Button>
      </div>
      {value.length ? (
        <ul className="divide-y rounded-md border border-slate-200">
          {value.map((m, i) => (
            <li key={`${m.userId}-${m.role}`} className="flex items-center gap-3 px-3 py-2 text-sm">
              <span className="flex-1">{name(m.userId)}</span>
              <Badge tone={m.role === 'CHAIR' ? 'purple' : m.role === 'MS' ? 'blue' : 'gray'}>{ROLE_NAMES[m.role]}</Badge>
              <button type="button" className="text-slate-400 hover:text-red-600" onClick={() => onChange(value.filter((_, j) => j !== i))} aria-label="Remove"><Trash2 className="h-4 w-4" /></button>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-slate-400">No members added yet.</p>}
      <p className="text-xs text-slate-500">Exactly one Chairperson{roles.includes('MS') ? ' and at least one Member Secretary are' : ' is'} required. Reviews are done offline; the {roles.includes('MS') ? 'Member Secretary' : 'Abstract Manager'} records the recommendation.</p>
    </div>
  );
}

export function validateCommittee(members, { requireMs = true } = {}) {
  if (!members?.length) return 'Add the committee members';
  const chairs = members.filter((m) => m.role === 'CHAIR').length;
  if (chairs !== 1) return 'Assign exactly one Chairperson';
  if (requireMs && !members.some((m) => m.role === 'MS')) return 'Assign at least one Member Secretary';
  return null;
}

function useLabels(type, parentAll) {
  const items = useMaster(type, parentAll ? undefined : undefined);
  return useMemo(() => (id) => items.find((i) => i.id === Number(id))?.label || (id ? `#${id}` : '—'), [items]);
}

function Form3View({ f3 }) {
  const dz = useLabels('DZONGKHAG');
  const gw = useLabels('GEWOG');
  const vl = useLabels('VILLAGE');
  if (!f3) return <p className="text-sm text-slate-400">Form 3 not provided</p>;
  return (
    <div className="space-y-4">
      <DL items={[
        ['Species involvement', (f3.speciesInvolvement || []).map((s) => INVOLVEMENT.find((x) => x.id === s)?.label || s).join(', ')],
        ['Approval from relevant authorities', f3.authorityApproval == null ? '—' : f3.authorityApproval ? 'Yes' : 'No'],
        ['Where animals will be housed', f3.housing || '—'], ['Source of animals', f3.source || '—'],
        ['Subject of previous research', f3.previousResearch == null ? '—' : f3.previousResearch ? 'Yes' : 'No'],
        f3.previousResearch && ['Details of previous research', f3.previousResearchDetails],
      ]} />
      <div><p className="text-xs font-medium uppercase text-slate-500">Significance of the research</p><p className="mt-0.5 whitespace-pre-line text-sm">{f3.significance || '—'}</p></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <p className="mb-1 text-xs font-medium uppercase text-slate-500">Locations</p>
          <ul className="space-y-0.5 text-sm">{(f3.locations || []).map((l, i) => <li key={i}>{[dz(l.dzongkhagId), gw(l.gewogId), vl(l.villageId)].join(' › ')}</li>)}</ul>
        </div>
        <div>
          <p className="mb-1 text-xs font-medium uppercase text-slate-500">Species & number of animals</p>
          <ul className="space-y-0.5 text-sm">{(f3.species || []).map((s, i) => <li key={i}>{s.label || `#${s.speciesId}`}: <span className="font-medium">{s.number || '—'}</span></li>)}</ul>
        </div>
      </div>
      <p className="rounded bg-slate-50 px-3 py-2 text-xs text-slate-600">{f3.declaration ? '✔ Declaration accepted: ' : '✘ Declaration not accepted: '}{FORM3_DECLARATION}</p>
    </div>
  );
}

function ProposalBody({ p }) {
  const area = useLabels('CATEGORY');
  const ft = useLabels('FUNDING_TYPE');
  const cur = useLabels('CURRENCY');
  const ai = useLabels('AI_CATEGORY');
  const r = p.researcher || {};
  return (
    <div className="space-y-6">
      <Section title="Proposal">
        <DL items={[
          ['Proposal ID', p.code], ['Type', p.type === 'EXTERNAL' ? 'External (International)' : 'Internal (National)'],
          ['Research period', `${fmtDate(p.periodFrom)} – ${fmtDate(p.periodTo)}`], ['Thematic areas', (p.thematicAreaIds || []).map(area).join(', ')],
          ['Approval authority', p.type === 'EXTERNAL' ? 'Chairperson, LRAC' : 'Chairperson, LRTC'], ['Current version', `v${p.version}`],
        ]} />
        <p className="text-base font-medium text-slate-900">{p.title}</p>
      </Section>
      <Section title="Researcher">
        <DL items={[['Name', r.name], ['CID', r.cid], ['Agency', r.agency], ['Designation', r.designation], ['Email', r.email], ['Contact', [r.contactCountryCode, r.contactNumber].filter(Boolean).join(' ')], ['Time allocated', r.timeEffort ? `${r.timeEffort}%` : '—']]} />
      </Section>
      {(p.coResearchers || []).length > 0 && (
        <Section title="Co-researchers">
          <Table rowKey="email" columns={[{ key: 'name', label: 'Name' }, { key: 'timeAllocation', label: 'Time %', render: (c) => `${c.timeAllocation}%` }, { key: 'email', label: 'Email' }, { key: 'contact', label: 'Contact', render: (c) => [c.contactCountryCode, c.contactNumber].filter(Boolean).join(' ') }]} rows={p.coResearchers} />
        </Section>
      )}
      <Section title="Funding">
        {(p.funding || []).length ? (
          <Table rowKey="i" columns={[{ key: 't', label: 'Type', render: (f) => <>{ft(f.fundingTypeId)}{f.donorName && <span className="text-slate-500"> – {f.donorName}</span>}</> }, { key: 'c', label: 'Currency', render: (f) => (f.currencyId ? cur(f.currencyId) : '—') }, { key: 'amount', label: 'Amount', className: 'text-right', render: (f) => Number(f.amount || 0).toLocaleString() }]} rows={p.funding.map((f, i) => ({ ...f, i }))} />
        ) : <p className="text-sm text-slate-400">No funding declared</p>}
        <p className="text-right text-sm">Total funding: <span className="font-semibold">{Number(p.totalFunding || 0).toLocaleString()}</span></p>
      </Section>
      <Section title="Compliance">
        <DL items={[
          ['Ethical clearance', p.ethicalClearance ? `Yes – ${p.ethicsTypes.map((t) => (t === 'ANIMAL' ? 'Animal' : 'Human')).join(', ')}` : 'No'],
          ['Material transfer', p.materialTransfer ? 'Yes – MTA required' : 'No'],
          ['AI used', p.aiUsed ? `Yes – ${ai(p.aiCategoryId)}, ${p.aiPercent ?? '?'}%` : 'No'],
          p.aiUsed && ['AI declaration', p.aiDeclaration ? 'Declared' : 'Not declared'],
        ]} />
      </Section>
      {p.ethicsTypes?.includes('ANIMAL') && <Section title="LRED Form 3 – Animal research ethics"><Form3View f3={p.form3} /></Section>}
    </div>
  );
}

function SnapshotModal({ proposalId, version, onClose }) {
  const { data, error, loading } = useApi(version ? `/proposals/${proposalId}/versions/${version}` : null);
  return (
    <Modal open={!!version} onClose={onClose} title={`Proposal snapshot – version ${version}`} size="lg">
      {loading ? <Spinner /> : error ? <ErrorBox error={error} /> : data && (
        <div className="space-y-4">
          <p className="text-xs text-slate-500">Captured {fmtDateTime(data.createdAt)}</p>
          <ProposalBody p={{ ...data.snapshot, ethicsTypes: data.snapshot.ethicsTypes || [] }} />
          <Section title="Attachments at this version">
            <ul className="text-sm">{(data.snapshot.files || []).map((f) => <li key={f.id}>{FILE_KINDS[f.kind] || f.kind}: {f.originalName} (v{f.version})</li>)}</ul>
          </Section>
        </div>
      )}
    </Modal>
  );
}

function CommitteeTools({ p, reload }) {
  const toast = useToast();
  const [notes, setNotes] = useState('');
  const [run, busy] = useAction();
  const saveNotes = () => run(async () => { await api.post(`/proposals/${p.id}/committee-notes`, { notes }); setNotes(''); reload(); }, 'Committee notes recorded');
  const upload = (fl) => run(async () => {
    const fd = new FormData();
    fl.forEach((f) => fd.append('files', f));
    fd.append('kind', 'REVISED_BY_COMMITTEE');
    await api.upload(`/proposals/${p.id}/files`, fd);
    reload();
  }, 'Annotated proposal uploaded').catch(() => {});
  return (
    <Card title="Member Secretary – consolidate committee review">
      <div className="space-y-3">
        <Notice>The committee reviews offline. Record the consolidated comments below, upload the annotated proposal if returning for revision, then record the recommendation using the actions above.</Notice>
        <Textarea label="Committee notes / comments" value={notes} onChange={(e) => setNotes(e.target.value)} rows={4} />
        <div className="flex justify-end"><Button size="sm" loading={busy} disabled={!notes.trim()} onClick={() => saveNotes().catch(() => toast('Could not save notes', 'error'))}>Record notes</Button></div>
        <FilePicker label="Revised / annotated proposal (for 'Accept with revision')" accept=".doc,.docx,.pdf" multiple onFiles={upload} disabled={busy} />
      </div>
    </Card>
  );
}

export default function ProposalDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const { data: p, error, loading, reload } = useApi(`/proposals/${id}`);
  const [tab, setTab] = useState('details');
  const [snapshot, setSnapshot] = useState(null);
  if (loading && !p) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  if (!p) return null;

  const dl = (f) => download(`/proposals/${p.id}/files/${f.id}/download`, f.originalName).catch((e) => toast(e.message, 'error'));
  const isOwner = p.access === 'owner';
  const myCommittee = p.committee.filter((c) => c.userId === user.id);
  const isActiveMs = (p.status === 'LRTC_REVIEW' && myCommittee.some((c) => c.committee === 'LRTC' && c.role === 'MS')) || (p.status === 'LRAC_REVIEW' && myCommittee.some((c) => c.committee === 'LRAC' && c.role === 'MS'));
  const groups = Object.entries(FILE_KINDS).map(([k, label]) => [label, p.files.filter((f) => f.kind === k).map((f) => ({ ...f, badge: `v${f.version}` }))]).filter(([, fs]) => fs.length);
  const comments = p.history.filter((h) => h.remarks);

  const onRun = async (action, { remarks, data }) => { await api.post(`/proposals/${p.id}/actions/${action}`, { remarks, data }); await reload(); };
  const extraFields = (a, data, setData) => {
    if (a.action === 'ACCEPT_SCREENING' || a.action === 'ASSIGN_LRAC') {
      const committee = a.action === 'ASSIGN_LRAC' ? 'LRAC' : 'LRTC';
      return (
        <div>
          <p className="mb-2 text-sm font-medium text-slate-700">Assign {committee} committee</p>
          <CommitteeBuilder value={data.members || []} onChange={(members) => setData({ ...data, members })} self={user} categoryIds={p.thematicAreaIds}
            poolRoles={committee === 'LRAC' ? ['COMMITTEE_MEMBER', 'LRAC_MEMBER_SECRETARY'] : ['COMMITTEE_MEMBER', 'MEMBER_SECRETARY']} />
        </div>
      );
    }
    if (a.action === 'RECOMMEND_REVISION' && !p.files.some((f) => f.kind === 'REVISED_BY_COMMITTEE' && f.version === p.version)) {
      return <Notice tone="amber">Tip: upload the annotated proposal in the Member Secretary panel before returning it for revision.</Notice>;
    }
    return null;
  };
  const validate = (a, data) => (['ACCEPT_SCREENING', 'ASSIGN_LRAC'].includes(a.action) ? validateCommittee(data.members) : null);

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        back="/app/proposals"
        title={p.title}
        subtitle={<span className="flex flex-wrap items-center gap-2"><span className="font-mono">{p.code}</span> · v{p.version} <StatusBadge code={p.status} label={p.statusLabel} /><Badge tone={p.type === 'EXTERNAL' ? 'purple' : 'blue'}>{p.type === 'EXTERNAL' ? 'External' : 'Internal'}</Badge><DueChip dueAt={p.dueAt} /></span>}
        actions={<>
          {isOwner && ['DRAFT', 'RETURNED', 'REVISION_REQUIRED'].includes(p.status) && <LinkButton to={`/app/proposals/${p.id}/edit`} icon={Pencil}>{p.status === 'DRAFT' ? 'Edit draft' : 'Edit & resubmit'}</LinkButton>}
          {p.status === 'APPROVED' && p.endorsementLetter && <Button variant="success" icon={FileSignature} onClick={() => openBlob(`/proposals/${p.id}/endorsement.pdf`).catch((e) => toast(e.message, 'error'))}>Endorsement letter</Button>}
        </>}
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="min-w-0 space-y-4">
          <WorkflowActions actions={p.actions} onRun={onRun} extraFields={extraFields} validate={validate} />
          {isOwner && ['RETURNED', 'REVISION_REQUIRED'].includes(p.status) && (
            <Notice tone="amber">This proposal has been returned to you. Review the comments in the history, revise the proposal and resubmit it against the same Proposal ID.</Notice>
          )}
          {isActiveMs && <CommitteeTools p={p} reload={reload} />}
          <Card>
            <Tabs value={tab} onChange={setTab} tabs={[{ value: 'details', label: 'Proposal' }, { value: 'files', label: 'Attachments', count: p.files.length }, { value: 'versions', label: 'Versions', count: p.versions.length }, { value: 'history', label: 'History & comments', count: comments.length }]} />
            {tab === 'details' && <ProposalBody p={p} />}
            {tab === 'files' && (groups.length ? <div className="space-y-4">{groups.map(([label, fs]) => <div key={label}><p className="mb-1 text-xs font-semibold uppercase text-slate-500">{label}</p><FileList files={fs} onDownload={dl} /></div>)}</div> : <p className="text-sm text-slate-400">No attachments</p>)}
            {tab === 'versions' && (
              <Table columns={[{ key: 'version', label: 'Version', render: (v) => `v${v.version}` }, { key: 'uploadedBy', label: 'Submitted by' }, { key: 'createdAt', label: 'Timestamp', render: (v) => fmtDateTime(v.createdAt) }, { key: 'x', label: '', render: (v) => <Button size="sm" variant="link" onClick={() => setSnapshot(v.version)}>View</Button> }]} rows={p.versions} empty="No submitted versions yet" />
            )}
            {tab === 'history' && <Timeline items={p.history} />}
          </Card>
        </div>
        <aside className="space-y-4">
          <Card title="Status">
            <DL items={[['Stage', p.statusLabel], ['Submitted', fmtDate(p.submittedAt)], ['Due', p.dueAt ? fmtDate(p.dueAt) : '—'], ['Recommendation', p.recommendation ? p.recommendation.replace(/_/g, ' ').toLowerCase() : '—'], p.endorsedAt && ['Endorsed', fmtDate(p.endorsedAt)]]} />
          </Card>
          <Card title="Committee">
            {p.committee.length ? (
              <ul className="space-y-2 text-sm">
                {p.committee.map((c) => <li key={c.id} className="flex items-center justify-between gap-2"><span>{c.name}{c.userId === user.id && <span className="text-slate-400"> (me)</span>}</span><Badge tone={c.role === 'CHAIR' ? 'purple' : c.role === 'MS' ? 'blue' : 'gray'}>{c.committee} {ROLE_NAMES[c.role]}</Badge></li>)}
              </ul>
            ) : <p className="text-sm text-slate-400">Not yet assigned</p>}
          </Card>
          {comments.length > 0 && (
            <Card title="Latest comments">
              <ul className="space-y-2 text-sm">{comments.slice(-3).reverse().map((h) => <li key={h.id} className="rounded bg-slate-50 p-2"><p className="whitespace-pre-line">{h.remarks}</p><p className="mt-1 text-xs text-slate-500">{h.actor} · {fmtDate(h.at)}</p></li>)}</ul>
              <button type="button" className="mt-2 text-xs text-brand-600 hover:underline" onClick={() => setTab('history')}>View full history</button>
            </Card>
          )}
          <Link to="/app/proposals" className="block text-center text-xs text-brand-600 hover:underline">← All proposals</Link>
        </aside>
      </div>
      <SnapshotModal proposalId={p.id} version={snapshot} onClose={() => setSnapshot(null)} />
    </div>
  );
}
