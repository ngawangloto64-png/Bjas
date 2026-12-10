import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Pencil } from 'lucide-react';
import { api, download } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useApi, useMaster } from '../../lib/hooks';
import { fmtDate } from '../../lib/format';
import { Badge, Button, Card, DL, ErrorBox, FileList, LinkButton, MultiSelect, Notice, PageHeader, Section, Spinner, StatusBadge, Timeline, useAction, useToast } from '../../components/ui';
import { DueChip, WorkflowActions } from '../../components/workflow';
import { CommitteeBuilder, validateCommittee } from './ProposalDetail';

const MANAGERS = ['ABSTRACT_MANAGER', 'SYSTEM_ADMIN'];

export default function AbstractDetail() {
  const { id } = useParams();
  const { user, activeRole } = useAuth();
  const toast = useToast();
  const { data: a, error, loading, reload } = useApi(`/abstracts/${id}`);
  const cats = useMaster('CATEGORY');
  const [editCats, setEditCats] = useState(null);
  const [run, busy] = useAction();
  if (loading && !a) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  if (!a) return null;

  const catLabel = (cid) => cats.find((c) => c.id === cid)?.label || `#${cid}`;
  const info = a.authorInfo || {};
  const isManager = MANAGERS.includes(activeRole) && a.access === 'staff';
  const canEditCats = isManager && !['ACCEPTED', 'REJECTED', 'WITHDRAWN', 'DRAFT'].includes(a.status);

  const onRun = async (action, { remarks, data }) => { await api.post(`/abstracts/${a.id}/actions/${action}`, { remarks, data }); await reload(); };
  const extraFields = (act, data, setData) => {
    if (act.action !== 'ACCEPT_SCREENING') return null;
    return (
      <div className="space-y-4">
        <div>
          <p className="mb-2 text-sm font-medium text-slate-700">Assign abstract committee</p>
          <CommitteeBuilder value={data.members || []} onChange={(members) => setData({ ...data, members })} roles={['CHAIR', 'MEMBER']} poolRoles={['ABSTRACT_COMMITTEE', 'ABSTRACT_MANAGER']} self={user} categoryIds={a.categoryIds} />
        </div>
        <MultiSelect label="Category (change if required)" options={cats} value={data.categoryIds || a.categoryIds} onChange={(v) => setData({ ...data, categoryIds: v })} />
      </div>
    );
  };
  const validate = (act, data) => (act.action === 'ACCEPT_SCREENING' ? validateCommittee(data.members, { requireMs: false }) : null);
  const saveCats = () => run(async () => { await api.put(`/abstracts/${a.id}`, { categoryIds: editCats }); setEditCats(null); await reload(); }, 'Category updated').catch(() => {});

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        back="/app/abstracts"
        title={a.title}
        subtitle={<span className="flex flex-wrap items-center gap-2"><span className="font-mono">{a.code}</span><StatusBadge code={a.status} label={a.statusLabel} /><DueChip dueAt={a.dueAt} /></span>}
        actions={a.access === 'owner' && a.status === 'DRAFT' ? <LinkButton to={`/app/abstracts/${a.id}/edit`} icon={Pencil}>Edit & submit</LinkButton> : null}
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="min-w-0 space-y-4">
          <WorkflowActions actions={a.actions} onRun={onRun} extraFields={extraFields} validate={validate} />
          {isManager && a.status === 'COMMITTEE_REVIEW' && <Notice>The committee reviews offline. Record the committee's recommendation using the actions above.</Notice>}
          <Card>
            <div className="space-y-6">
              <Section title="Abstract">
                <DL items={[['Call / event', a.event?.title], ['Venue', a.event?.venue], ['Year of publication', a.yearOfPublication], ['Submitted', fmtDate(a.submittedAt)]]} />
                <div>
                  <p className="text-xs font-medium uppercase text-slate-500">Category</p>
                  {editCats ? (
                    <div className="mt-1 flex flex-wrap items-end gap-2">
                      <div className="min-w-[16rem] flex-1"><MultiSelect options={cats} value={editCats} onChange={setEditCats} /></div>
                      <Button size="sm" loading={busy} disabled={!editCats.length} onClick={saveCats}>Save</Button>
                      <Button size="sm" variant="ghost" onClick={() => setEditCats(null)}>Cancel</Button>
                    </div>
                  ) : (
                    <div className="mt-1 flex flex-wrap items-center gap-1">
                      {a.categoryIds.map((c) => <Badge key={c}>{catLabel(c)}</Badge>)}
                      {canEditCats && <Button size="sm" variant="link" onClick={() => setEditCats(a.categoryIds)}>Edit</Button>}
                    </div>
                  )}
                </div>
                {a.body && <div><p className="text-xs font-medium uppercase text-slate-500">Abstract text</p><p className="mt-1 whitespace-pre-line text-sm leading-relaxed">{a.body}</p></div>}
                {a.fileName && <FileList files={[{ id: 'f', originalName: a.fileName }]} onDownload={() => download(`/abstracts/${a.id}/file`, a.fileName).catch((e) => toast(e.message, 'error'))} />}
              </Section>
              <Section title="Authors">
                <DL items={[['Author', info.name], ['Designation', info.designation], ['Agency / affiliation', info.agency], ['Email', info.email], ['Contact', [info.contactCountryCode, info.contactNumber].filter(Boolean).join(' ')]]} />
                {(a.coAuthors || []).length > 0 && (
                  <div><p className="text-xs font-medium uppercase text-slate-500">Co-authors</p><ul className="mt-1 text-sm">{a.coAuthors.map((c, i) => <li key={i}>{c.name || '—'} &lt;{c.email}&gt;</li>)}</ul></div>
                )}
              </Section>
            </div>
          </Card>
          <Card title="History & remarks"><Timeline items={a.history} /></Card>
        </div>
        <aside className="space-y-4">
          <Card title="Status">
            <DL items={[['Stage', a.statusLabel], ['Due', a.dueAt ? fmtDate(a.dueAt) : '—'], ['Recommendation', a.recommendation ? a.recommendation.replace(/_/g, ' ').toLowerCase() : '—']]} />
          </Card>
          <Card title="Committee">
            {a.committee.length ? (
              <ul className="space-y-2 text-sm">{a.committee.map((c) => <li key={c.id} className="flex justify-between gap-2"><span>{c.name}{c.userId === user.id && <span className="text-slate-400"> (me)</span>}</span><Badge tone={c.role === 'CHAIR' ? 'purple' : 'gray'}>{c.role === 'CHAIR' ? 'Chairperson' : 'Member'}</Badge></li>)}</ul>
            ) : <p className="text-sm text-slate-400">Not yet assigned</p>}
          </Card>
        </aside>
      </div>
    </div>
  );
}
