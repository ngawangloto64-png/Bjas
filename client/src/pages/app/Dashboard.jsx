import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, Clock, ListTodo, RefreshCw } from 'lucide-react';
import { useApi } from '../../lib/hooks';
import { useAuth } from '../../lib/auth';
import { ROLE_LABELS, fmtDateTime } from '../../lib/format';
import { Badge, Button, Card, Empty, ErrorBox, PageHeader, Spinner, Tabs, cx } from '../../components/ui';
import { ChartView, DueChip } from '../../components/workflow';
import { useState } from 'react';
import GlassDashboard from './GlassDashboard';

const toneCls = {
  info: 'border-l-brand-500', warn: 'border-l-amber-500', danger: 'border-l-red-500', undefined: 'border-l-slate-300',
};

function StatCard({ c }) {
  const body = (
    <div className={cx('glass h-full rounded-2xl border-l-4 px-4 py-3', toneCls[c.tone], c.link && 'transition hover:-translate-y-0.5')}>
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{c.label}</p>
      <p className="mt-1 text-2xl font-semibold text-slate-900">{c.value ?? '—'}</p>
    </div>
  );
  return c.link ? <Link to={c.link} className="block">{body}</Link> : body;
}

function TaskList({ items, empty }) {
  const nav = useNavigate();
  if (!items.length) return <Empty title={empty} />;
  return (
    <ul className="space-y-2">
      {items.map((t) => (
        <li key={t.id}>
          <button type="button" onClick={() => nav(t.link)} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-white/60 px-4 py-3 text-left ring-1 ring-slate-900/5 transition hover:bg-white/80">
            <Badge tone="purple">{t.module}</Badge>
            <span className="font-mono text-xs text-slate-500">{t.code}</span>
            <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800">{t.title}</span>
            <span className="text-xs text-slate-500">{t.stage}</span>
            {t.unclaimed && <Badge tone="amber">Unclaimed</Badge>}
            <DueChip dueAt={t.dueAt} />
          </button>
        </li>
      ))}
    </ul>
  );
}

function Widget({ w }) {
  const nav = useNavigate();
  if (w.type === 'chart') {
    const hasData = w.chart?.data?.some((d) => Number(d.value) > 0 || Object.keys(d).length > 2);
    return <Card title={w.title}>{hasData ? <ChartView chart={{ ...w.chart, title: w.title }} /> : <p className="py-8 text-center text-sm text-slate-400">No data to display yet</p>}</Card>;
  }
  return (
    <Card title={w.title} bodyClass="p-0">
      {w.items?.length ? (
        <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
          {w.items.map((it, i) => (
            <li key={i}>
              <button type="button" disabled={!it.link} onClick={() => (it.link.startsWith('/app') ? nav(it.link) : nav(it.link))} className="block w-full px-4 py-2.5 text-left hover:bg-white/70 disabled:cursor-default">
                <p className={cx('text-sm font-medium', it.overdue ? 'text-red-700' : 'text-slate-800')}>{it.label}</p>
                {it.sub && <p className="text-xs text-slate-500">{it.sub}</p>}
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="px-4 py-8 text-center text-sm text-slate-400">Nothing to show</p>}
    </Card>
  );
}

export default function Dashboard() {
  const { user, activeRole } = useAuth();
  const { data, error, loading, reload } = useApi('/dashboard', null, [activeRole]);
  const [tab, setTab] = useState('pending');
  if (loading && !data) return <Spinner />;
  const tasks = data?.tasks || { pending: [], approaching: [], overdue: [] };
  const hasTasks = tasks.pending.length || ['AUTHOR', 'EIC', 'EDITORIAL_BOARD', 'REVIEWER', 'COPY_EDITOR', 'PUBLISHER', 'MEMBER_SECRETARY', 'LRAC_MEMBER_SECRETARY', 'COMMITTEE_MEMBER', 'ABSTRACT_MANAGER', 'ABSTRACT_COMMITTEE'].includes(activeRole);

  // every role: glass dashboard (hero, calendar, KPI cards) + work queue + role widgets
  if (data?.insights) {
    const h = data.insights.hero;
    const attention = activeRole === 'SYSTEM_ADMIN' ? h.pendingRequests + h.overdue + h.stalled + tasks.pending.length : tasks.pending.length;
    return (
      <div className="space-y-6">
        <ErrorBox error={error} />
        <GlassDashboard insights={data.insights} attention={attention} loading={loading} onRefresh={reload}>
          {activeRole !== 'SYSTEM_ADMIN' && !!data.cards?.length && (
            <section>
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">At a glance</h2>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
                {data.cards.map((c) => <StatCard key={c.label} c={c} />)}
              </div>
            </section>
          )}
          {hasTasks ? (
            <section className="glass rounded-[28px] p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-semibold text-slate-900">My work queue</h2>
                <Tabs value={tab} onChange={setTab} tabs={[{ value: 'pending', label: 'Pending', count: tasks.pending.length }, { value: 'approaching', label: 'Approaching TAT', count: tasks.approaching.length }, { value: 'overdue', label: 'Overdue', count: tasks.overdue.length }]} />
              </div>
              <TaskList items={tasks[tab]} empty={{ pending: 'No items pending your action', approaching: 'No items approaching their deadline', overdue: 'No overdue items' }[tab]} />
            </section>
          ) : null}
          {!!data.widgets?.length && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
              {data.widgets.map((w) => <Widget key={w.title} w={w} />)}
            </div>
          )}
          <p className="text-right text-xs text-slate-400">Live data · last refreshed {fmtDateTime(data.refreshedAt)}</p>
        </GlassDashboard>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome, ${user?.name?.split(' ')[0] || ''}`}
        subtitle={`${ROLE_LABELS[activeRole] || activeRole} dashboard · Last refreshed ${fmtDateTime(data?.refreshedAt)}`}
        actions={<Button variant="secondary" icon={RefreshCw} loading={loading} onClick={reload}>Refresh</Button>}
      />
      <ErrorBox error={error} />
      {!!data?.cards?.length && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {data.cards.map((c) => <StatCard key={c.label} c={c} />)}
        </div>
      )}
      {hasTasks ? (
        <section className="glass rounded-[28px] p-5">
          <Tabs value={tab} onChange={setTab} tabs={[{ value: 'pending', label: 'Pending', count: tasks.pending.length }, { value: 'approaching', label: 'Approaching TAT', count: tasks.approaching.length }, { value: 'overdue', label: 'Overdue', count: tasks.overdue.length }]} />
          <TaskList items={tasks[tab]} empty={{ pending: 'No items pending your action', approaching: 'No items approaching their deadline', overdue: 'No overdue items' }[tab]} />
        </section>
      ) : null}
      {!!data?.widgets?.length && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {data.widgets.map((w) => <Widget key={w.title} w={w} />)}
        </div>
      )}
    </div>
  );
}
