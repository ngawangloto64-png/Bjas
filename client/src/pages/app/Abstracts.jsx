import { useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, RotateCcw } from 'lucide-react';
import { useAuth } from '../../lib/auth';
import { useApi, useMaster } from '../../lib/hooks';
import { fmtDate } from '../../lib/format';
import { Badge, Button, Card, ErrorBox, Grid, Input, LinkButton, PageHeader, Select, Spinner, StatusBadge, Table } from '../../components/ui';
import { DueChip } from '../../components/workflow';

export const ABSTRACT_STATUSES = [['DRAFT', 'Draft'], ['SUBMITTED', 'Pending screening'], ['COMMITTEE_REVIEW', 'Committee review'], ['CHAIR_ENDORSEMENT', 'Pending endorsement'], ['ACCEPTED', 'Accepted'], ['REJECTED', 'Rejected'], ['WITHDRAWN', 'Withdrawn']];
const KEYS = ['q', 'eventId', 'status', 'categoryId', 'from', 'to'];

export default function Abstracts() {
  const { activeRole } = useAuth();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const filters = useMemo(() => Object.fromEntries(KEYS.map((k) => [k, sp.get(k) || ''])), [sp]);
  const { data, error, loading } = useApi('/abstracts', filters);
  const { data: events } = useApi('/events');
  const cats = useMaster('CATEGORY');
  const catLabel = (id) => cats.find((c) => c.id === id)?.label;
  const staff = ['ABSTRACT_MANAGER', 'SYSTEM_ADMIN', 'MANAGEMENT', 'ABSTRACT_COMMITTEE'].includes(activeRole);
  const openCalls = (events || []).filter((e) => e.isOpen);
  const set = (k, v) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); };

  const columns = [
    { key: 'code', label: 'Abstract ID', className: 'whitespace-nowrap font-medium text-brand-700' },
    { key: 'title', label: 'Title', render: (r) => <div><p className="line-clamp-2 max-w-md">{r.title}</p><p className="text-xs text-slate-500">{(r.categoryIds || []).map(catLabel).filter(Boolean).join(', ')}</p></div> },
    ...(staff ? [{ key: 'author', label: 'Author' }] : []),
    { key: 'event', label: 'Event', render: (r) => <span className="text-sm">{r.event?.title}</span> },
    { key: 'status', label: 'Status', render: (r) => <div className="space-y-1"><StatusBadge code={r.status} label={r.statusLabel} />{r.myCommitteeRole && <Badge className="ml-1" tone="purple">{r.myCommitteeRole === 'CHAIR' ? 'Chair' : 'Member'}</Badge>}{r.dueAt && <div><DueChip dueAt={r.dueAt} /></div>}</div> },
    { key: 'submittedAt', label: 'Submitted', className: 'whitespace-nowrap', render: (r) => fmtDate(r.submittedAt || r.updatedAt) },
  ];

  return (
    <div>
      <PageHeader
        title={activeRole === 'ABSTRACT_COMMITTEE' ? 'Assigned abstracts' : staff ? 'Abstracts' : 'My abstracts'}
        subtitle="Abstracts submitted against calls for the research symposium"
        actions={!staff || activeRole === 'ABSTRACT_MANAGER' ? <LinkButton to="/app/abstracts/new" icon={Plus}>Submit abstract</LinkButton> : null}
      />
      {!staff && openCalls.length > 0 && (
        <Card className="mb-4" title="Open calls for abstracts">
          <ul className="divide-y text-sm">
            {openCalls.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div><p className="font-medium">{e.title}</p><p className="text-xs text-slate-500">{e.venue} · closes {fmtDate(e.closeDate)} ({e.daysToClose} day(s) left)</p></div>
                <LinkButton to={`/app/abstracts/new?eventId=${e.id}`} variant="secondary">Submit</LinkButton>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Card className="mb-4">
        <Grid cols={3}>
          <Input label="Search" placeholder="Abstract ID, title or author" value={filters.q} onChange={(e) => set('q', e.target.value)} />
          <Select label="Event" value={filters.eventId} onChange={(e) => set('eventId', e.target.value)} placeholder="All events" options={(events || []).map((e) => ({ value: e.id, label: e.title }))} />
          <Select label="Status" value={filters.status.includes(',') ? '' : filters.status} onChange={(e) => set('status', e.target.value)} placeholder={filters.status.includes(',') ? 'Multiple' : 'All statuses'} options={ABSTRACT_STATUSES.map(([value, label]) => ({ value, label }))} />
          <Select label="Category" value={filters.categoryId} onChange={(e) => set('categoryId', e.target.value)} placeholder="All categories" options={cats} />
          <Input label="From" type="date" value={filters.from} onChange={(e) => set('from', e.target.value)} />
          <Input label="To" type="date" value={filters.to} onChange={(e) => set('to', e.target.value)} />
        </Grid>
        {KEYS.some((k) => filters[k]) && <div className="mt-3"><Button size="sm" variant="ghost" icon={RotateCcw} onClick={() => setSp({}, { replace: true })}>Clear filters</Button></div>}
      </Card>
      <ErrorBox error={error} />
      {loading && !data ? <Spinner /> : <Table columns={columns} rows={data || []} onRowClick={(r) => nav(`/app/abstracts/${r.id}`)} empty="No abstracts found" />}
    </div>
  );
}
