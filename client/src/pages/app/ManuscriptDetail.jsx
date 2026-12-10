import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Plus, UserX } from 'lucide-react';
import { api, download } from '../../lib/api';
import { useApi, useMaster } from '../../lib/hooks';
import { fmtDate, fmtDateTime, humanize } from '../../lib/format';
import {
  Badge, Button, Card, DL, ErrorBox, FileList, FilePicker, Grid, Modal, MultiSelect, Notice, PageHeader, Section, Select, Spinner,
  StatusBadge, Table, Tabs, Textarea, Timeline, useAction,
} from '../../components/ui';
import { DueChip, WorkflowActions } from '../../components/workflow';

export const REVIEW_SECTIONS = [
  ['title', 'Title'], ['overallWriteup', 'Overall write-up'], ['abstract', 'Abstract'], ['keywords', 'Key words'], ['introduction', 'Introduction'],
  ['materialsMethods', 'Materials and methods'], ['resultsDiscussion', 'Results and discussion'], ['figures', 'Figures'], ['tables', 'Tables'],
  ['conclusion', 'Conclusion'], ['references', 'References'], ['generalComments', 'General comments'],
];
const REC_LABEL = { ACCEPT: 'Accept', MAJOR: 'Accept with major revision', MINOR: 'Accept with minor revision', REJECT: 'Reject' };
const REC_TONE = { ACCEPT: 'green', MAJOR: 'amber', MINOR: 'blue', REJECT: 'red' };
const PURPOSE_LABEL = {
  SUBMISSION: 'Original submission', BLINDED_FOR_REVIEW: 'Blinded manuscript (for reviewers)', REVIEWED: 'Reviewed manuscripts', REVISION: 'Revised manuscript',
  EIC_ANNOTATED: 'Editor annotated', FINAL: 'Final manuscript', COPYEDITED: 'Copy-edited manuscript',
};
const sectionLabel = (k) => REVIEW_SECTIONS.find((s) => s[0] === k)?.[1] || humanize(k);

function Uploader({ msId, purpose, label, hint, accept = '.doc,.docx,.odt,.pdf', onDone }) {
  const [run, busy] = useAction();
  const onFiles = async (files) => {
    if (!files.length) return;
    const f = new FormData();
    files.forEach((x) => f.append('files', x));
    f.append('purpose', purpose);
    await run(() => api.upload(`/manuscripts/${msId}/files`, f), 'File uploaded');
    onDone?.();
  };
  return (
    <div className={busy ? 'pointer-events-none opacity-60' : ''}>
      <FilePicker label={label} hint={hint} accept={accept} multiple onFiles={(fs) => onFiles(fs).catch(() => {})} />
    </div>
  );
}

// ── action-specific form fields ──────────────────────────────────────────────
function usePool(role, categoryIds = []) {
  const [rows, setRows] = useState([]);
  const key = `${role}:${categoryIds.join(',')}`;
  useEffect(() => { api.get('/users/pool', { role, categoryIds: categoryIds.join(',') }).then(setRows).catch(() => setRows([])); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return rows;
}

function ReviewerPicker({ ms, value, onChange, label = 'Reviewers', hint }) {
  const pool = usePool('REVIEWER', ms.categoryIds || []);
  const options = pool.map((u) => ({ id: u.id, label: `${u.name}${u.matches ? ' ★' : ''}`, hint: `${u.specialisations.map((s) => s.label).join(', ') || 'No specialisation'} · ${u.pendingReviews} pending` }));
  return <MultiSelect label={label} required options={options} value={value || []} onChange={onChange} hint={hint || '★ = specialisation matches the manuscript category. At least 2 reviewers are required.'} />;
}

function AssignTeam({ ms, data, setData }) {
  const ces = usePool('COPY_EDITOR');
  const pubs = usePool('PUBLISHER');
  const sections = useMaster('SECTION');
  const categories = useMaster('CATEGORY');
  return (
    <div className="space-y-4">
      <Notice>The blinded manuscript you uploaded will be forwarded to the reviewers together with your remarks. The author is notified and an author account is created if needed.</Notice>
      <ReviewerPicker ms={ms} value={data.reviewerIds} onChange={(v) => setData({ ...data, reviewerIds: v })} />
      <Grid cols={2}>
        <MultiSelect label="Copy editor" required options={ces.map((u) => ({ id: u.id, label: u.name }))} value={data.copyEditorIds || []} onChange={(v) => setData({ ...data, copyEditorIds: v })} />
        <MultiSelect label="Publisher" required options={pubs.map((u) => ({ id: u.id, label: u.name }))} value={data.publisherIds || []} onChange={(v) => setData({ ...data, publisherIds: v })} />
        <Select label="Section (optional change)" value={data.sectionId || ''} onChange={(e) => setData({ ...data, sectionId: e.target.value ? Number(e.target.value) : undefined })} placeholder={`Keep: ${ms.section || '—'}`} options={sections} />
        <MultiSelect label="Category (optional change)" options={categories} value={data.categoryIds || []} onChange={(v) => setData({ ...data, categoryIds: v })} placeholder={`Keep: ${(ms.categories || []).join(', ') || '—'}`} />
      </Grid>
    </div>
  );
}

function RejectReason({ data, setData }) {
  const reasons = useMaster('REJECTION_REASON');
  return <Select label="Rejection reason" required value={data.rejectionReasonId || ''} onChange={(e) => setData({ ...data, rejectionReasonId: Number(e.target.value) || undefined })} options={reasons} />;
}

function EscalateTo({ data, setData }) {
  const eics = usePool('EIC');
  const ebms = usePool('EDITORIAL_BOARD');
  const opts = [...eics.map((u) => ({ value: u.id, label: `${u.name} (Editor-in-Chief)` })), ...ebms.map((u) => ({ value: u.id, label: `${u.name} (Editorial Board)` }))];
  return (
    <div className="space-y-2">
      <Select label="Escalate to editor" required value={data.toUserId || ''} onChange={(e) => setData({ ...data, toUserId: Number(e.target.value) || undefined })} options={opts} />
      <p className="text-xs text-slate-500">Editors who are authors or co-authors of this manuscript are rejected by the system. Record the reason for escalation in the remarks.</p>
    </div>
  );
}

// ── panels ───────────────────────────────────────────────────────────────────
function FilesPanel({ ms }) {
  const [run] = useAction();
  const groups = useMemo(() => {
    const g = {};
    for (const f of ms.files || []) (g[f.purpose] ||= []).push({ ...f, badge: f.round > 1 ? `Round ${f.round}` : null });
    return g;
  }, [ms.files]);
  const keys = Object.keys(groups);
  if (!keys.length) return <p className="text-sm text-slate-400">No files</p>;
  return (
    <div className="space-y-4">
      {keys.map((k) => (
        <div key={k}>
          <p className="mb-1 text-xs font-semibold uppercase text-slate-500">{PURPOSE_LABEL[k] || humanize(k)}</p>
          <FileList files={groups[k]} onDownload={(f) => run(() => download(`/manuscripts/${ms.id}/files/${f.id}/download`, f.originalName)).catch(() => {})} />
        </div>
      ))}
    </div>
  );
}

function ReviewsPanel({ ms, reload }) {
  const [run, busy] = useAction();
  const [notes, setNotes] = useState({});
  const isEditor = ms.viewerType === 'editor';
  const rounds = [...new Set((ms.reviews || []).map((r) => r.round))].sort((a, b) => b - a);
  if (!ms.reviews?.length) return <p className="text-sm text-slate-400">{ms.viewerType === 'author' ? 'Reviewer comments are shared with you once an editorial decision is made.' : 'No reviews received yet.'}</p>;
  return (
    <div className="space-y-6">
      {rounds.map((round) => (
        <div key={round} className="space-y-3">
          <p className="text-xs font-semibold uppercase text-slate-500">Round {round}</p>
          {ms.reviews.filter((r) => r.round === round).map((r) => (
            <div key={r.id} className="rounded-lg border border-slate-200">
              <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-slate-50 px-3 py-2">
                <span className="font-medium">{r.alias}</span>
                {isEditor && r.reviewerName && <span className="text-xs text-slate-500">({r.reviewerName})</span>}
                <Badge tone={REC_TONE[r.recommendation]}>{REC_LABEL[r.recommendation] || r.recommendation}</Badge>
                <span className="ml-auto text-xs text-slate-400">{fmtDate(r.submittedAt)}</span>
                {r.reviewedFileId && <Button size="sm" variant="link" onClick={() => run(() => download(`/manuscripts/${ms.id}/files/${r.reviewedFileId}/download`)).catch(() => {})}>Reviewed file</Button>}
              </div>
              <dl className="divide-y divide-slate-100">
                {REVIEW_SECTIONS.filter(([k]) => r.comments?.[k]).map(([k, l]) => (
                  <div key={k} className="grid gap-1 px-3 py-2 sm:grid-cols-4"><dt className="text-xs font-medium uppercase text-slate-500">{l}</dt><dd className="whitespace-pre-line text-sm sm:col-span-3">{r.comments[k]}</dd></div>
                ))}
                {!REVIEW_SECTIONS.some(([k]) => r.comments?.[k]) && <p className="px-3 py-2 text-sm text-slate-400">No written comments – see the reviewed file.</p>}
              </dl>
              {(r.eicNotes || isEditor) && (
                <div className="border-t border-slate-100 bg-amber-50/50 px-3 py-2">
                  <p className="text-xs font-semibold uppercase text-amber-700">Editor's remarks to author</p>
                  {isEditor ? (
                    <div className="mt-1 flex flex-col gap-2 sm:flex-row">
                      <Textarea rows={2} className="flex-1" value={notes[r.id] ?? r.eicNotes ?? ''} onChange={(e) => setNotes({ ...notes, [r.id]: e.target.value })} placeholder="Additional remarks forwarded to the author with this review" />
                      <Button size="sm" variant="secondary" loading={busy} onClick={() => run(() => api.put(`/manuscripts/${ms.id}/reviews/${r.id}/eic-notes`, { eicNotes: notes[r.id] ?? r.eicNotes ?? '' }), 'Remarks saved').then(reload).catch(() => {})}>Save</Button>
                    </div>
                  ) : <p className="whitespace-pre-line text-sm">{r.eicNotes}</p>}
                </div>
              )}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function AuthorResponses({ ms }) {
  if (!ms.authorResponses?.length) return <p className="text-sm text-slate-400">No responses yet</p>;
  return (
    <div className="space-y-4">
      {ms.authorResponses.map((ar) => (
        <div key={ar.id || ar.round}>
          <p className="mb-1 text-xs font-semibold uppercase text-slate-500">Round {ar.round}</p>
          <Table rowKey="_k" columns={[{ key: 'reviewAlias', label: 'Reviewer' }, { key: 'section', label: 'Section', render: (x) => sectionLabel(x.section) }, { key: 'comment', label: 'Comment', className: 'max-w-xs whitespace-pre-line' }, { key: 'response', label: 'Response / rectification', className: 'max-w-sm whitespace-pre-line' }]} rows={(ar.responses || []).map((x, i) => ({ ...x, _k: i }))} />
        </div>
      ))}
    </div>
  );
}

function RevisionResponder({ ms, reload }) {
  const [run, busy] = useAction();
  const current = ms.authorResponses?.find((a) => a.round === ms.round)?.responses || [];
  const items = useMemo(() => {
    const out = [];
    for (const r of (ms.reviews || []).filter((x) => x.round === ms.round)) {
      const secs = REVIEW_SECTIONS.filter(([k]) => r.comments?.[k]);
      if (!secs.length) out.push({ reviewAlias: r.alias, section: 'generalComments', comment: '(See reviewed file)' });
      for (const [k] of secs) out.push({ reviewAlias: r.alias, section: k, comment: r.comments[k] });
      if (r.eicNotes) out.push({ reviewAlias: `${r.alias} – Editor`, section: 'generalComments', comment: r.eicNotes });
    }
    return out;
  }, [ms]);
  const [resp, setResp] = useState(() => Object.fromEntries(items.map((it, i) => [i, current.find((c) => c.reviewAlias === it.reviewAlias && c.section === it.section)?.response || ''])));
  const revisionUploaded = (ms.files || []).some((f) => f.purpose === 'REVISION' && f.round === ms.round);
  const save = () => run(() => api.post(`/manuscripts/${ms.id}/responses`, { responses: items.map((it, i) => ({ ...it, response: resp[i] })) }), 'Responses saved').then(reload).catch(() => {});
  return (
    <Card title="Respond to reviewer comments" actions={<Badge tone="amber">{ms.revisionType === 'MAJOR' ? 'Major revision' : 'Minor revision'}</Badge>}>
      <div className="space-y-4">
        <Notice tone="amber">Respond to each comment and describe the revision or rectification made. Then upload the revised manuscript and click “Resubmit revised manuscript”.</Notice>
        {items.map((it, i) => (
          <div key={i} className="rounded-md border border-slate-200 p-3">
            <p className="text-xs font-semibold text-brand-700">{it.reviewAlias} · {sectionLabel(it.section)}</p>
            <p className="mb-2 whitespace-pre-line text-sm text-slate-700">{it.comment}</p>
            <Textarea rows={2} value={resp[i] || ''} onChange={(e) => setResp({ ...resp, [i]: e.target.value })} placeholder="Your response / revision made" />
          </div>
        ))}
        {!items.length && <p className="text-sm text-slate-400">No reviewer comments for this round.</p>}
        <div className="flex justify-end"><Button loading={busy} onClick={save}>Save responses</Button></div>
        <Uploader msId={ms.id} purpose="REVISION" label={`Revised manuscript${revisionUploaded ? ' (uploaded ✓ – you may replace)' : ''}`} hint="Microsoft Word or OpenOffice format" accept=".doc,.docx,.odt" onDone={reload} />
      </div>
    </Card>
  );
}

function AssignmentsPanel({ ms, reload }) {
  const [run, busy] = useAction();
  const [adding, setAdding] = useState(false);
  const [pick, setPick] = useState([]);
  const underReview = ms.status === 'UNDER_REVIEW';
  return (
    <Card title="Reviewer assignments" actions={underReview && <Button size="sm" variant="secondary" icon={Plus} onClick={() => { setPick([]); setAdding(true); }}>Add reviewer</Button>}>
      <Table
        columns={[
          { key: 'round', label: 'Round' }, { key: 'alias', label: 'Alias' }, { key: 'reviewerName', label: 'Reviewer' },
          { key: 'status', label: 'Status', render: (a) => <Badge tone={a.status === 'SUBMITTED' ? 'green' : a.status === 'CANCELLED' ? 'gray' : 'blue'}>{humanize(a.status)}</Badge> },
          { key: 'dueAt', label: 'Due', render: (a) => (a.status === 'ASSIGNED' ? <DueChip dueAt={a.dueAt} /> : fmtDate(a.submittedAt)) },
          { key: 'recommendation', label: 'Recommendation', render: (a) => (a.recommendation ? <Badge tone={REC_TONE[a.recommendation]}>{REC_LABEL[a.recommendation]}</Badge> : '—') },
          { key: 'x', label: '', render: (a) => (underReview && a.status === 'ASSIGNED' && a.round === ms.round ? <Button size="sm" variant="ghost" icon={UserX} loading={busy} onClick={() => window.confirm(`Cancel the assignment of ${a.reviewerName}?`) && run(() => api.del(`/manuscripts/${ms.id}/reviewers/${a.id}`), 'Assignment cancelled').then(reload).catch(() => {})}>Cancel</Button> : null) },
        ]}
        rows={(ms.assignments || []).slice().sort((a, b) => b.round - a.round)}
        empty="No reviewers assigned yet"
      />
      <Modal open={adding} title="Add replacement reviewer" onClose={() => setAdding(false)} footer={<><Button variant="secondary" onClick={() => setAdding(false)}>Cancel</Button><Button loading={busy} disabled={pick.length !== 1} onClick={() => run(() => api.post(`/manuscripts/${ms.id}/reviewers`, { reviewerId: pick[0] }), 'Reviewer assigned').then(() => { setAdding(false); reload(); }).catch(() => {})}>Assign</Button></>}>
        <ReviewerPicker ms={ms} value={pick} onChange={(v) => setPick(v.slice(-1))} label="Reviewer" hint="Select one reviewer. ★ = matching specialisation." />
      </Modal>
    </Card>
  );
}

function ClassificationEditor({ ms, reload }) {
  const sections = useMaster('SECTION');
  const categories = useMaster('CATEGORY');
  const [s, setS] = useState(ms.sectionId || '');
  const [c, setC] = useState(ms.categoryIds || []);
  const [run, busy] = useAction();
  return (
    <div className="space-y-3">
      <Select label="Section" value={s} onChange={(e) => setS(Number(e.target.value) || '')} options={sections} />
      <MultiSelect label="Category" options={categories} value={c} onChange={setC} />
      <Button size="sm" variant="secondary" loading={busy} onClick={() => run(() => api.put(`/manuscripts/${ms.id}`, { sectionId: s, categoryIds: c }), 'Classification updated').then(reload).catch(() => {})}>Save classification</Button>
    </div>
  );
}

// ── page ─────────────────────────────────────────────────────────────────────
export default function ManuscriptDetail() {
  const { id } = useParams();
  const { data: ms, error, loading, reload } = useApi(`/manuscripts/${id}`);
  const [tab, setTab] = useState('overview');
  if (loading && !ms) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  if (!ms) return null;
  const vt = ms.viewerType;
  const isEditor = vt === 'editor';
  const st = ms.status;
  const since = (purpose) => (ms.files || []).some((f) => f.purpose === purpose && f.round === ms.round);

  const runAction = (action, { remarks, data }) => api.post(`/manuscripts/${ms.id}/actions/${action}`, { remarks, data }).then(reload);
  const extraFields = (a, data, setData) => {
    if (a.action === 'ACCEPT_SCREENING') return <AssignTeam ms={ms} data={data} setData={setData} />;
    if (a.action === 'REJECT' || a.action === 'REJECT_SCREENING') return <RejectReason data={data} setData={setData} />;
    if (a.action === 'ESCALATE') return <EscalateTo data={data} setData={setData} />;
    if (a.action === 'FORWARD_TO_REVIEWERS') return <ReviewerPicker ms={ms} value={data.reviewerIds} onChange={(v) => setData({ ...data, reviewerIds: v })} label="Reviewers (optional)" hint="Leave empty to forward to the same reviewers as the previous round." />;
    if (a.action === 'CONFIRM_PUBLICATION') return <Notice tone="green">By confirming you agree that the final manuscript has been proof-read and you wish to proceed with publication.</Notice>;
    return null;
  };
  const validate = (a, d) => {
    if (a.action === 'ACCEPT_SCREENING') {
      if ((d.reviewerIds || []).length < 2) return 'Assign at least 2 reviewers';
      if (!(d.copyEditorIds || []).length) return 'Assign a copy editor';
      if (!(d.publisherIds || []).length) return 'Assign a publisher';
    }
    if ((a.action === 'REJECT' || a.action === 'REJECT_SCREENING') && !d.rejectionReasonId) return 'Select a rejection reason';
    if (a.action === 'ESCALATE' && !d.toUserId) return 'Select an editor';
    return null;
  };

  // context-sensitive hints & upload tools
  const tools = [];
  if (isEditor && ['SUBMITTED', 'REVISION_SUBMITTED'].includes(st)) {
    tools.push(
      <Card key="blind" title="Blinded manuscript for reviewers">
        {!since('BLINDED_FOR_REVIEW') || st === 'REVISION_SUBMITTED' ? <Notice tone="amber">Upload an anonymised copy of the manuscript (author names & affiliations removed) before {st === 'SUBMITTED' ? 'accepting and forwarding it' : 'forwarding the revision'} to reviewers. Document properties are stripped automatically.</Notice> : <Notice tone="green">Blinded manuscript uploaded.</Notice>}
        <div className="mt-3"><Uploader msId={ms.id} purpose="BLINDED_FOR_REVIEW" label="Upload blinded manuscript" onDone={reload} /></div>
      </Card>,
    );
  }
  if (isEditor && st === 'ACCEPTED') {
    tools.push(<Card key="final" title="Final manuscript">{!since('FINAL') && <Notice tone="amber">Upload the final manuscript before sending it to the author for proof-reading.</Notice>}<div className="mt-3"><Uploader msId={ms.id} purpose="FINAL" label="Upload final manuscript" onDone={reload} /></div></Card>);
  }
  if (isEditor && ['EDITOR_DECISION', 'REVISION_SUBMITTED', 'ACCEPTED'].includes(st)) {
    tools.push(<Card key="ann" title="Annotated manuscript for author (optional)"><Uploader msId={ms.id} purpose="EIC_ANNOTATED" label="Re-upload manuscript with editor's remarks" onDone={reload} /></Card>);
  }
  if (vt === 'copyeditor' && st === 'COPY_EDITING') {
    tools.push(<Card key="ce" title="Copy-edited manuscript">{!since('COPYEDITED') && <Notice tone="amber">Upload the copy-edited manuscript before completing copy editing.</Notice>}<div className="mt-3"><Uploader msId={ms.id} purpose="COPYEDITED" label="Upload copy-edited manuscript" onDone={reload} /></div></Card>);
  }
  if (vt === 'author' && st === 'AUTHOR_PROOFREADING') {
    tools.push(<Notice key="proof" tone="amber">The final manuscript is ready for your proof-reading. Download it from the Files tab, then confirm to proceed with publication or decline.</Notice>);
  }

  const tabs = [
    { value: 'overview', label: 'Overview' },
    { value: 'files', label: 'Files', count: ms.files?.length },
    { value: 'reviews', label: 'Reviews', count: ms.reviews?.length },
    ...(ms.authorResponses?.length ? [{ value: 'responses', label: 'Author responses' }] : []),
    { value: 'history', label: 'History' },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        back="/app/manuscripts"
        title={ms.title}
        subtitle={<span className="flex flex-wrap items-center gap-2"><span className="font-mono">{ms.code}</span><StatusBadge code={st} label={ms.statusLabel} />{ms.round > 1 && <Badge>Round {ms.round}</Badge>}<DueChip dueAt={ms.dueAt} />{ms.isInterimHandled && isEditor && <Badge tone="purple">Interim EIC</Badge>}</span>}
      />
      <WorkflowActions actions={ms.actions} onRun={runAction} extraFields={extraFields} validate={validate} />
      {tools.length > 0 && <div className="grid gap-4 lg:grid-cols-2">{tools}</div>}
      {vt === 'author' && st === 'REVISION_REQUIRED' && <RevisionResponder ms={ms} reload={reload} />}
      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      {tab === 'overview' && (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <Card title="Manuscript details">
              <div className="space-y-4">
                {ms.subtitle && <p className="text-sm italic text-slate-600">{ms.subtitle}</p>}
                <DL items={[['Section', ms.section], ['Category', ms.categories?.join(', ')], ['Keywords', ms.keywords?.join(', ')], ['Submitted', fmtDateTime(ms.submittedAt)], ['Last updated', fmtDateTime(ms.updatedAt)], ms.rejectionReason && ['Rejection reason', `${ms.rejectionReason}${ms.rejectionStage ? ` (${humanize(ms.rejectionStage)})` : ''}`], ms.publicationConsent && ['Publication consent', humanize(ms.publicationConsent)]]} />
                {ms.abstract && <Section title="Abstract"><p className="whitespace-pre-line text-sm text-slate-700">{ms.abstract}</p></Section>}
                {ms.commentsToEditor && <Section title="Comments to the editor"><p className="whitespace-pre-line text-sm">{ms.commentsToEditor}</p></Section>}
              </div>
            </Card>
            {isEditor && (ms.assignments?.length > 0 || st === 'UNDER_REVIEW') && <AssignmentsPanel ms={ms} reload={reload} />}
          </div>
          <div className="space-y-4">
            {ms.authorInfo && (
              <Card title="Corresponding author">
                <DL items={[['Name', ms.authorInfo.name], ['Email', ms.authorInfo.email], ['Country', ms.authorInfo.country], ['Affiliation', ms.authorInfo.agency || ms.authorInfo.affiliation], ['Contact', [ms.authorInfo.contactCountryCode, ms.authorInfo.contactNumber].filter(Boolean).join(' ')], ms.authorInfo.orcid && ['ORCID', ms.authorInfo.orcid]]} />
              </Card>
            )}
            {!!ms.contributors?.length && (
              <Card title="Contributors / co-authors">
                <ul className="space-y-2 text-sm">
                  {ms.contributors.map((c) => <li key={c.id}><p className="font-medium">{c.name}{c.isCorresponding && <Badge className="ml-1" tone="blue">Corresponding</Badge>}</p><p className="text-xs text-slate-500">{[c.email, c.affiliation].filter(Boolean).join(' · ')}</p></li>)}
                </ul>
              </Card>
            )}
            {isEditor && (
              <Card title="Editorial team">
                <DL items={[['Handling editor', ms.handlingEditor || 'Unclaimed'], ['Copy editor(s)', ms.copyEditors?.filter(Boolean).join(', ') || '—'], ['Publisher(s)', ms.publishers?.filter(Boolean).join(', ') || '—']]} />
              </Card>
            )}
            {isEditor && !['PUBLISHED', 'REJECTED', 'WITHDRAWN'].includes(st) && <Card title="Classification"><ClassificationEditor ms={ms} reload={reload} /></Card>}
          </div>
        </div>
      )}
      {tab === 'files' && <Card title="Files"><FilesPanel ms={ms} /></Card>}
      {tab === 'reviews' && <Card title="Peer reviews"><ReviewsPanel ms={ms} reload={reload} /></Card>}
      {tab === 'responses' && <Card title="Author responses to reviewer comments"><AuthorResponses ms={ms} /></Card>}
      {tab === 'history' && <Card title="Workflow history"><Timeline items={ms.history} /></Card>}
    </div>
  );
}

