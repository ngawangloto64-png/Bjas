import { useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, RotateCcw } from 'lucide-react';
import { useAuth } from '../../lib/auth';
import { useApi, useMaster } from '../../lib/hooks';
import { fmtDate } from '../../lib/format';
import { Badge, Button, Card, ErrorBox, Grid, Input, LinkButton, PageHeader, Pager, Select, Spinner, StatusBadge, Table } from '../../components/ui';
import { DueChip } from '../../components/workflow';

export const PROPOSAL_STATUSES = [
  ['DRAFT', 'Draft'], ['SUBMITTED', 'Initial screening'], ['RETURNED', 'Returned for correction'], ['LRTC_REVIEW', 'LRTC review'],
  ['REVISION_REQUIRED', 'Revision required'], ['LRTC_ENDORSEMENT', 'Pending LRTC endorsement'], ['LRAC_SETUP', 'Forwarded to LRAC'],
  ['LRAC_REVIEW', 'LRAC review'], ['LRAC_ENDORSEMENT', 'Pending LRAC endorsement'], ['APPROVED', 'Approved'], ['REJECTED', 'Rejected'], ['WITHDRAWN', 'Withdrawn'],
];

const FILTER_KEYS = ['q', 'status', 'type', 'thematicAreaId', 'from', 'to', 'agency', 'fundingTypeId'];

export default function Proposals() {
  const { activeRole } = useAuth();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const filters = useMemo(() => Object.fromEntries(FILTER_KEYS.map((k) => [k, sp.get(k) || ''])), [sp]);
  const page = Number(sp.get('page') || 1);
  const { data, error, loading } = useApi('/proposals', { ...filters, page, pageSize: 20 });
  const areas = useMaster('CATEGORY');
  const fundingTypes = useMaster('FUNDING_TYPE');
  const isStaff = ['MEMBER_SECRETARY', 'LRAC_MEMBER_SECRETARY', 'COMMITTEE_MEMBER', 'SYSTEM_ADMIN', 'MANAGEMENT'].includes(activeRole);

  const set = (k, v) => {
    const n = new URLSearchParams(sp);
    if (v) n.set(k, v); else n.delete(k);
    n.delete('page');
    setSp(n, { replace: true });
  };
  const statusValue = filters.status.includes(',') ? '' : filters.status;

  const columns = [
    { key: 'code', label: 'Proposal ID', className: 'whitespace-nowrap font-medium text-brand-700' },
    { key: 'title', label: 'Research title', render: (r) => <span className="line-clamp-2 max-w-md">{r.title}</span> },
    ...(isStaff ? [{ key: 'researcher', label: 'Researcher', render: (r) => <div><p>{r.researcher || '—'}</p><p className="text-xs text-slate-500">{r.agency}</p></div> }] : []),
    { key: 'type', label: 'Type', render: (r) => <Badge tone={r.type === 'EXTERNAL' ? 'purple' : 'blue'}>{r.type === 'EXTERNAL' ? 'External' : 'Internal'}</Badge> },
    { key: 'status', label: 'Status', render: (r) => <div className="space-y-1"><StatusBadge code={r.status} label={r.statusLabel} />{r.dueAt && <div><DueChip dueAt={r.dueAt} /></div>}</div> },
    { key: 'version', label: 'Ver.', render: (r) => `v${r.version}` },
    { key: 'totalFunding', label: 'Funding', className: 'text-right whitespace-nowrap', render: (r) => (r.totalFunding ? Number(r.totalFunding).toLocaleString() : '—') },
    ...(activeRole === 'COMMITTEE_MEMBER' || activeRole === 'MEMBER_SECRETARY' || activeRole === 'LRAC_MEMBER_SECRETARY'
      ? [{ key: 'myCommitteeRoles', label: 'My role', render: (r) => (r.myCommitteeRoles?.length ? r.myCommitteeRoles.map((x) => <Badge key={x} className="mr-1">{x}</Badge>) : '—') }] : []),
    { key: 'updatedAt', label: 'Updated', className: 'whitespace-nowrap', render: (r) => fmtDate(r.submittedAt || r.updatedAt) },
  ];

  return (
    <div>
      <PageHeader
        title={activeRole === 'LRAC_MEMBER_SECRETARY' ? 'External research proposals' : activeRole === 'COMMITTEE_MEMBER' ? 'Assigned research proposals' : 'Research proposals'}
        subtitle="Submission, technical review (LRTC) and endorsement (LRTC/LRAC) of research proposals"
        actions={!isStaff || activeRole === 'MEMBER_SECRETARY' ? <LinkButton to="/app/proposals/new" icon={Plus}>New proposal</LinkButton> : null}
      />
      <Card className="mb-4">
        <Grid cols={4}>
          <Input label="Search" placeholder="Proposal ID, title or researcher" value={filters.q} onChange={(e) => set('q', e.target.value)} />
          <Select label="Status" value={statusValue} onChange={(e) => set('status', e.target.value)} placeholder={filters.status.includes(',') ? 'Multiple (from dashboard)' : 'All statuses'} options={PROPOSAL_STATUSES.map(([value, label]) => ({ value, label }))} />
          <Select label="Proposal type" value={filters.type} onChange={(e) => set('type', e.target.value)} placeholder="All types" options={[{ value: 'INTERNAL', label: 'Internal (National)' }, { value: 'EXTERNAL', label: 'External (International)' }]} />
          <Select label="Thematic area" value={filters.thematicAreaId} onChange={(e) => set('thematicAreaId', e.target.value)} placeholder="All areas" options={areas} />
          {isStaff && <Input label="Agency" value={filters.agency} onChange={(e) => set('agency', e.target.value)} />}
          {isStaff && <Select label="Funding source" value={filters.fundingTypeId} onChange={(e) => set('fundingTypeId', e.target.value)} placeholder="All sources" options={fundingTypes} />}
          <Input label="From" type="date" value={filters.from} onChange={(e) => set('from', e.target.value)} />
          <Input label="To" type="date" value={filters.to} onChange={(e) => set('to', e.target.value)} />
        </Grid>
        {FILTER_KEYS.some((k) => filters[k]) && <div className="mt-3"><Button size="sm" variant="ghost" icon={RotateCcw} onClick={() => setSp({}, { replace: true })}>Clear filters</Button></div>}
      </Card>
      <ErrorBox error={error} />
      {loading && !data ? <Spinner /> : (
        <>
          <p className="mb-2 text-xs text-slate-500">{data?.total ?? 0} proposal(s)</p>
          <Table columns={columns} rows={data?.rows || []} onRowClick={(r) => nav(`/app/proposals/${r.id}`)} empty={isStaff ? 'No proposals match the filters' : 'You have not created any research proposals yet'} />
          <Pager page={page} pageSize={20} total={data?.total || 0} onPage={(p) => { const n = new URLSearchParams(sp); n.set('page', p); setSp(n); }} />
        </>
      )}
    </div>
  );
}
