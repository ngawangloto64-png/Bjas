import { Fragment, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useApi } from '../../lib/hooks';
import { ROLE_LABELS, fmtDateTime } from '../../lib/format';
import { Badge, Button, Card, ErrorBox, Input, PageHeader, Pager, Spinner } from '../../components/ui';

const EMPTY = { q: '', entityType: '', entityId: '', userId: '', from: '', to: '' };

function Json({ label, value }) {
  if (value == null) return null;
  return (
    <div className="min-w-0 flex-1">
      <p className="mb-1 text-xs font-semibold uppercase text-slate-500">{label}</p>
      <pre className="max-h-64 overflow-auto rounded bg-slate-900 p-2 text-[11px] leading-relaxed text-slate-100">{JSON.stringify(value, null, 2)}</pre>
    </div>
  );
}

export default function Audit() {
  const [sp] = useSearchParams();
  const [draft, setDraft] = useState({ ...EMPTY, q: sp.get('q') || '' });
  const [filters, setFilters] = useState(draft);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(null);
  const { data, loading, error } = useApi('/audit', { ...filters, to: filters.to ? `${filters.to}T23:59:59` : '', page, pageSize: 50 });
  const apply = (e) => { e?.preventDefault(); setPage(1); setFilters(draft); };
  const set = (p) => setDraft((d) => ({ ...d, ...p }));
  return (
    <div>
      <PageHeader title="Audit trail" subtitle="Every create, update, workflow action, login, report view and export is recorded" />
      <Card>
        <form onSubmit={apply} className="mb-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-7 lg:items-end">
          <Input label="Action" placeholder="e.g. LOGIN, WORKFLOW" value={draft.q} onChange={(e) => set({ q: e.target.value })} />
          <Input label="Entity type" placeholder="MANUSCRIPT" value={draft.entityType} onChange={(e) => set({ entityType: e.target.value.toUpperCase() })} />
          <Input label="Entity ID" value={draft.entityId} onChange={(e) => set({ entityId: e.target.value })} />
          <Input label="User ID" inputMode="numeric" value={draft.userId} onChange={(e) => set({ userId: e.target.value.replace(/\D/g, '') })} />
          <Input label="From" type="date" value={draft.from} onChange={(e) => set({ from: e.target.value })} />
          <Input label="To" type="date" value={draft.to} onChange={(e) => set({ to: e.target.value })} />
          <div className="flex gap-2">
            <Button type="submit">Filter</Button>
            <Button variant="secondary" onClick={() => { setDraft(EMPTY); setFilters(EMPTY); setPage(1); }}>Reset</Button>
          </div>
        </form>
        <ErrorBox error={error} />
        {loading && !data ? <Spinner /> : (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr><th className="w-6" /><th className="px-3 py-2 text-left">Time</th><th className="px-3 py-2 text-left">User</th><th className="px-3 py-2 text-left">Role</th><th className="px-3 py-2 text-left">Action</th><th className="px-3 py-2 text-left">Entity</th><th className="px-3 py-2 text-left">IP</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.rows || []).map((r) => {
                  const hasDetail = r.before != null || r.after != null || r.meta != null;
                  const isOpen = open === r.id;
                  return (
                    <Fragment key={r.id}>
                      <tr className={hasDetail ? 'cursor-pointer hover:bg-white/70' : ''} onClick={() => hasDetail && setOpen(isOpen ? null : r.id)}>
                        <td className="pl-2 text-slate-400">{hasDetail && (isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />)}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-xs">{fmtDateTime(r.createdAt)}</td>
                        <td className="px-3 py-2">{r.userName || (r.userId ? `#${r.userId}` : <span className="text-slate-400">anonymous</span>)}</td>
                        <td className="px-3 py-2 text-xs">{ROLE_LABELS[r.role] || r.role || '—'}</td>
                        <td className="px-3 py-2"><Badge tone={/FAILED|DELETE|REJECT/.test(r.action) ? 'red' : /LOGIN/.test(r.action) ? 'purple' : 'blue'}>{r.action}</Badge></td>
                        <td className="px-3 py-2 font-mono text-xs">{r.entityType ? `${r.entityType}${r.entityId ? ` #${r.entityId}` : ''}` : '—'}</td>
                        <td className="px-3 py-2 font-mono text-xs text-slate-500">{r.ip || '—'}</td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-slate-50"><td colSpan={7} className="px-4 py-3"><div className="flex flex-col gap-3 lg:flex-row"><Json label="Before" value={r.before} /><Json label="After" value={r.after} /><Json label="Meta" value={r.meta} /></div></td></tr>
                      )}
                    </Fragment>
                  );
                })}
                {!data?.rows?.length && <tr><td colSpan={7} className="px-3 py-8 text-center text-slate-400">No audit records match the filters</td></tr>}
              </tbody>
            </table>
          </div>
        )}
        <Pager page={page} pageSize={50} total={data?.total || 0} onPage={setPage} />
        {data && <p className="mt-2 text-xs text-slate-500">{data.total.toLocaleString()} record(s)</p>}
      </Card>
    </div>
  );
}
