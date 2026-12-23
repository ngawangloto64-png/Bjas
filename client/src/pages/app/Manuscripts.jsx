import { useNavigate, useSearchParams } from 'react-router-dom';
import { Upload, X } from 'lucide-react';
import { useApi, useMaster } from '../../lib/hooks';
import { useAuth } from '../../lib/auth';
import { fmtDate } from '../../lib/format';
import { Badge, Button, ErrorBox, Input, LinkButton, PageHeader, Pager, Select, Spinner, StatusBadge, Table, FilterBar } from '../../components/ui';
import { DueChip } from '../../components/workflow';

export const MS_STATUSES = [
  ['DRAFT', 'Draft'], ['SUBMITTED', 'Pending initial screening'], ['UNDER_REVIEW', 'Under peer review'], ['EDITOR_DECISION', 'Pending editorial decision'],
  ['REVISION_REQUIRED', 'Revision required'], ['REVISION_SUBMITTED', 'Revision submitted'], ['ACCEPTED', 'Accepted'], ['AUTHOR_PROOFREADING', 'Author proof-reading'],
  ['COPY_EDITING', 'Copy editing'], ['READY_TO_PUBLISH', 'Ready to publish'], ['PUBLISHED', 'Published'], ['REJECTED', 'Rejected'], ['WITHDRAWN', 'Withdrawn'],
];

const FILTERS = ['q', 'status', 'sectionId', 'categoryId', 'from', 'to', 'isBhutanese'];

export default function Manuscripts() {
  const { activeRole } = useAuth();
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate();
  const sections = useMaster('SECTION');
  const categories = useMaster('CATEGORY');
  const page = Number(sp.get('page') || 1);
  const params = { ...Object.fromEntries(FILTERS.map((k) => [k, sp.get(k) || ''])), page, pageSize: 20 };
  const { data, error, loading } = useApi('/manuscripts', params, [activeRole]);
  const isReviewer = activeRole === 'REVIEWER';
  const isAuthor = activeRole === 'AUTHOR';
  const set = (k, v) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); n.delete('page'); setSp(n, { replace: true }); };
  const statusVal = sp.get('status') || '';
  const multiStatus = statusVal.includes(',');

  const open = (r) => {
    if (isReviewer) return nav(r.reviewId ? `/app/reviews/${r.reviewId}` : `/app/manuscripts/${r.id}`);
    if (r.status === 'DRAFT' && isAuthor) return nav(`/submit?id=${r.id}`);
    nav(`/app/manuscripts/${r.id}`);
  };

  const columns = [
    { key: 'code', label: 'Manuscript ID', className: 'whitespace-nowrap font-mono text-xs', render: (r) => r.code },
    { key: 'title', label: 'Title', render: (r) => <div><p className="font-medium text-slate-800">{r.title}</p><p className="text-xs text-slate-500">{[r.section, ...(r.categories || [])].filter(Boolean).join(' · ')}{r.round > 1 ? ` · Round ${r.round}` : ''}</p></div> },
    ...(!isReviewer && !isAuthor ? [{ key: 'correspondingAuthor', label: 'Corresponding author', render: (r) => <span>{r.correspondingAuthor}{r.isBhutanese ? <Badge className="ml-1" tone="purple">BT</Badge> : null}</span> }] : []),
    { key: 'status', label: 'Status', render: (r) => <StatusBadge code={r.status} label={r.statusLabel} /> },
    ...(isReviewer ? [{ key: 'reviewStatus', label: 'My review', render: (r) => <Badge tone={r.reviewStatus === 'SUBMITTED' ? 'green' : 'blue'}>{r.reviewStatus === 'SUBMITTED' ? 'Submitted' : 'Pending'}</Badge> }] : []),
    { key: 'submittedAt', label: 'Submitted', className: 'whitespace-nowrap', render: (r) => fmtDate(r.submittedAt) },
    { key: 'dueAt', label: 'Due', render: (r) => ((isReviewer ? r.reviewDue : r.dueAt) ? <DueChip dueAt={isReviewer ? r.reviewDue : r.dueAt} done={isReviewer && r.reviewStatus === 'SUBMITTED'} /> : null) },
  ];

  const activeFilters = FILTERS.filter((k) => sp.get(k));
  return (
    <div>
      <PageHeader
        title={isAuthor ? 'My manuscripts' : activeRole === 'COPY_EDITOR' ? 'Copy editing' : 'Manuscripts'}
        subtitle={isReviewer ? 'Manuscripts assigned to you for double-blind review' : 'Track every manuscript through the editorial workflow'}
        actions={isAuthor && <LinkButton to="/submit" icon={Upload}>Upload manuscript</LinkButton>}
      />
      <FilterBar activeCount={activeFilters.length}>
        <Input placeholder={isReviewer ? 'Search ID or title' : 'Search ID, title or author'} defaultValue={sp.get('q') || ''} onKeyDown={(e) => e.key === 'Enter' && set('q', e.target.value)} onBlur={(e) => e.target.value !== (sp.get('q') || '') && set('q', e.target.value)} />
        {multiStatus ? (
          <div className="flex items-center gap-2 rounded-md border border-slate-300 px-3 py-1.5 text-sm">
            <span className="truncate">{statusVal.split(',').map((s) => MS_STATUSES.find((x) => x[0] === s)?.[1] || s).join(', ')}</span>
            <button type="button" onClick={() => set('status', '')} aria-label="Clear status"><X className="h-4 w-4 text-slate-400" /></button>
          </div>
        ) : (
          <Select value={statusVal} onChange={(e) => set('status', e.target.value)} placeholder="All statuses" options={MS_STATUSES.map(([value, label]) => ({ value, label }))} />
        )}
        <Select value={sp.get('sectionId') || ''} onChange={(e) => set('sectionId', e.target.value)} placeholder="All sections" options={sections} />
        <Select value={sp.get('categoryId') || ''} onChange={(e) => set('categoryId', e.target.value)} placeholder="All categories" options={categories} />
        <Input type="date" value={sp.get('from') || ''} onChange={(e) => set('from', e.target.value)} aria-label="From date" />
        <Input type="date" value={sp.get('to') || ''} onChange={(e) => set('to', e.target.value)} aria-label="To date" />
        {!isReviewer && !isAuthor && (
          <Select value={sp.get('isBhutanese') || ''} onChange={(e) => set('isBhutanese', e.target.value)} placeholder="Bhutanese & international" options={[{ value: 'true', label: 'Bhutanese' }, { value: 'false', label: 'Non-Bhutanese' }]} />
        )}
        {activeFilters.length > 0 && <Button variant="ghost" onClick={() => setSp({}, { replace: true })}>Clear filters</Button>}
      </FilterBar>
      <ErrorBox error={error} />
      {loading && !data ? <Spinner /> : (
        <>
          <p className="mb-2 text-xs text-slate-500">{data?.total ?? 0} manuscript(s)</p>
          <Table columns={columns} rows={data?.rows || []} onRowClick={open} empty="No manuscripts match the selected filters" />
          <Pager page={page} pageSize={20} total={data?.total || 0} onPage={(p) => { const n = new URLSearchParams(sp); n.set('page', p); setSp(n); }} />
        </>
      )}
    </div>
  );
}
