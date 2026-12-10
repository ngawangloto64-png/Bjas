import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApi } from '../../lib/hooks';
import { fmtDate } from '../../lib/format';
import { Badge, ErrorBox, PageHeader, Spinner, Table, Tabs } from '../../components/ui';
import { DueChip } from '../../components/workflow';

export default function Reviews() {
  const { data, error, loading } = useApi('/reviews');
  const [tab, setTab] = useState('pending');
  const nav = useNavigate();
  if (loading && !data) return <Spinner />;
  const rows = data || [];
  const pending = rows.filter((r) => r.status === 'ASSIGNED');
  const done = rows.filter((r) => r.status === 'SUBMITTED');
  const list = tab === 'pending' ? pending : tab === 'overdue' ? pending.filter((r) => r.overdue) : done;
  return (
    <div>
      <PageHeader title="My reviews" subtitle="Double-blind peer review – author identities are never shown to reviewers" />
      <ErrorBox error={error} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'pending', label: 'Pending', count: pending.length }, { value: 'overdue', label: 'Overdue', count: pending.filter((r) => r.overdue).length }, { value: 'done', label: 'Completed', count: done.length }]} />
      <Table
        rows={list}
        onRowClick={(r) => nav(`/app/reviews/${r.id}`)}
        empty={tab === 'done' ? 'No completed reviews yet' : 'No reviews pending'}
        columns={[
          { key: 'code', label: 'Manuscript ID', className: 'font-mono text-xs whitespace-nowrap', render: (r) => r.manuscript.code },
          { key: 'title', label: 'Title', render: (r) => <span className="font-medium">{r.manuscript.title}</span> },
          { key: 'round', label: 'Round', render: (r) => (r.manuscript.isResubmission ? <Badge tone="amber">Resubmission · round {r.round}</Badge> : <Badge>Round {r.round}</Badge>) },
          { key: 'status', label: 'Status', render: (r) => <Badge tone={r.status === 'SUBMITTED' ? 'green' : 'blue'}>{r.status === 'SUBMITTED' ? 'Submitted' : 'Pending'}</Badge> },
          { key: 'due', label: 'Due / submitted', render: (r) => (r.status === 'SUBMITTED' ? fmtDate(r.submittedAt) : <DueChip dueAt={r.dueAt} />) },
        ]}
      />
    </div>
  );
}
