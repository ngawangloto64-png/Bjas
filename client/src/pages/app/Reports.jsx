import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { FileSpreadsheet, FileText, Presentation, RefreshCw, X } from 'lucide-react';
import { api, download, qs } from '../../lib/api';
import { useApi, useMaster } from '../../lib/hooks';
import { useAuth } from '../../lib/auth';
import { fmtDate, fmtDateTime } from '../../lib/format';
import { Badge, Button, Card, Empty, ErrorBox, Input, PageHeader, Select, Spinner, Table, useAction } from '../../components/ui';
import { ChartView } from '../../components/workflow';
import { MS_STATUSES } from './Manuscripts';

const PR_STATUSES = ['SUBMITTED', 'RETURNED', 'LRTC_REVIEW', 'REVISION_REQUIRED', 'LRTC_ENDORSEMENT', 'LRAC_SETUP', 'LRAC_REVIEW', 'LRAC_ENDORSEMENT', 'APPROVED', 'REJECTED', 'WITHDRAWN'];
const AB_STATUSES = ['SUBMITTED', 'COMMITTEE_REVIEW', 'CHAIR_ENDORSEMENT', 'ACCEPTED', 'REJECTED', 'WITHDRAWN'];
const lbl = (s) => s.toLowerCase().replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()).replace(/Lrtc|Lrac/g, (m) => m.toUpperCase());
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// which filters apply to which report
const FILTERS = {
  INDIVIDUAL: ['categoryId', 'status'],
  EIC: ['sectionId', 'categoryId', 'status', 'isBhutanese'],
  REVIEWER: ['categoryId', 'status'],
  COPY_EDITOR: ['status'],
  PUBLISHER: ['volumeId', 'sectionId', 'categoryId'],
  EDITORIAL_BOARD: ['sectionId', 'categoryId', 'status'],
  PROPOSALS: ['type', 'categoryId', 'status', 'agency', 'fundingTypeId'],
  ABSTRACTS: ['eventId', 'categoryId', 'status'],
};
function statusOptions(code) {
  if (code === 'PROPOSALS') return PR_STATUSES.map((s) => ({ value: s, label: lbl(s) }));
  if (code === 'ABSTRACTS') return AB_STATUSES.map((s) => ({ value: s, label: lbl(s) }));
  if (code === 'REVIEWER') return [{ value: 'Reviewed', label: 'Reviewed' }, { value: 'Pending', label: 'Pending' }];
  if (code === 'COPY_EDITOR') return ['COPY_EDITING', 'READY_TO_PUBLISH', 'PUBLISHED'].map((s) => ({ value: s, label: lbl(s) }));
  return MS_STATUSES.filter(([s]) => s !== 'DRAFT').map(([value, label]) => ({ value, label }));
}
const matches = (cell, v) => (Array.isArray(cell) ? cell.includes(v) : String(cell) === String(v));
const cellText = (v, type) => (v == null || v === '' ? '—' : type === 'date' ? fmtDate(v) : Array.isArray(v) ? v.join(', ') : String(v));

export default function Reports() {
  const { activeRole } = useAuth();
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate();
  const list = useApi('/reports', null, [activeRole]);
  const code = sp.get('code') || list.data?.[0]?.code;
  const [filters, setFilters] = useState({});
  const [applied, setApplied] = useState({});
  const [drill, setDrill] = useState(null);
  const [report, setReport] = useState(null);
  const [err, setErr] = useState(null);
  const [loading, setLoading] = useState(false);
  const [run, busy] = useAction();
  const categories = useMaster('CATEGORY');
  const sections = useMaster('SECTION');
  const funding = useMaster('FUNDING_TYPE');
  const events = useApi(code === 'ABSTRACTS' ? '/events' : null);
  const volumes = useApi(code === 'PUBLISHER' ? '/publishing/volumes' : null);

  useEffect(() => { setFilters({}); setApplied({}); setDrill(null); }, [code]);
  useEffect(() => {
    if (!code) return;
    setLoading(true); setErr(null);
    api.get(`/reports/${code}`, applied).then((r) => { setReport(r); setLoading(false); }).catch((e) => { setErr(e); setReport(null); setLoading(false); });
  }, [code, applied]);

  const rows = useMemo(() => {
    if (!report) return [];
    if (!drill) return report.rows;
    return report.rows.filter((r) => Object.entries(drill.filter).every(([k, v]) => matches(r[k], v)));
  }, [report, drill]);

  const f = (k) => filters[k] || '';
  const setF = (k) => (e) => setFilters({ ...filters, [k]: e.target.value });
  const allowed = FILTERS[code] || [];
  const years = Array.from({ length: 12 }, (_, i) => new Date().getFullYear() - i);
  const exportFile = (format) => run(() => download(`/reports/${code}/export?${qs({ format, ...applied })}`), 'Export generated').catch(() => {});
  const logChartExport = (format, chart) => api.post(`/reports/${code}/export-log`, { format, chart, filters: applied }).catch(() => {});

  if (list.loading && !list.data) return <Spinner />;
  if (!list.data?.length) return <Empty title="No reports are available for your role" />;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reports"
        subtitle={report ? `${report.name} · generated ${fmtDateTime(report.generatedAt)} by ${report.generatedBy}` : 'Role-based reports with drill-down and export'}
        actions={<>
          <Button variant="secondary" icon={FileSpreadsheet} loading={busy} onClick={() => exportFile('xlsx')}>Excel</Button>
          <Button variant="secondary" icon={FileText} loading={busy} onClick={() => exportFile('pdf')}>PDF</Button>
          <Button variant="secondary" icon={Presentation} loading={busy} onClick={() => exportFile('pptx')}>PowerPoint</Button>
        </>}
      />
      <div className="space-y-3 glass rounded-2xl p-3">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Select value={code || ''} placeholder={false} onChange={(e) => setSp({ code: e.target.value })} options={list.data.map((r) => ({ value: r.code, label: r.name }))} aria-label="Report" />
          <Input placeholder="Search ID, title or name" value={f('q')} onChange={setF('q')} onKeyDown={(e) => e.key === 'Enter' && setApplied(filters)} />
          <Input type="date" value={f('from')} onChange={setF('from')} aria-label="From" title="From date" />
          <Input type="date" value={f('to')} onChange={setF('to')} aria-label="To" title="To date" />
          <Select value={f('year')} onChange={setF('year')} placeholder="Any year" options={years.map((y) => ({ value: y, label: y }))} />
          <Select value={f('month')} onChange={setF('month')} placeholder="Any month" disabled={!f('year')} options={MONTHS.map((m, i) => ({ value: i + 1, label: m }))} />
          {f('year') && f('month') && <Input type="number" min={1} max={31} placeholder="Day" value={f('date')} onChange={setF('date')} />}
          {allowed.includes('status') && <Select value={f('status')} onChange={setF('status')} placeholder="Any status" options={statusOptions(code)} />}
          {allowed.includes('categoryId') && <Select value={f('categoryId')} onChange={setF('categoryId')} placeholder={code === 'PROPOSALS' ? 'Any thematic area' : 'Any category'} options={categories} />}
          {allowed.includes('sectionId') && <Select value={f('sectionId')} onChange={setF('sectionId')} placeholder="Any section" options={sections} />}
          {allowed.includes('isBhutanese') && <Select value={f('isBhutanese')} onChange={setF('isBhutanese')} placeholder="Bhutanese & others" options={[{ value: 'true', label: 'Bhutanese' }, { value: 'false', label: 'Non-Bhutanese' }]} />}
          {allowed.includes('type') && <Select value={f('type')} onChange={setF('type')} placeholder="Internal & external" options={[{ value: 'INTERNAL', label: 'Internal (national)' }, { value: 'EXTERNAL', label: 'External (international)' }]} />}
          {allowed.includes('agency') && <Input placeholder="Agency" value={f('agency')} onChange={setF('agency')} />}
          {allowed.includes('fundingTypeId') && <Select value={f('fundingTypeId')} onChange={setF('fundingTypeId')} placeholder="Any funding source" options={funding} />}
          {allowed.includes('eventId') && <Select value={f('eventId')} onChange={setF('eventId')} placeholder="Any event" options={(events.data || []).map((e) => ({ value: e.id, label: e.title }))} />}
          {allowed.includes('volumeId') && <Select value={f('volumeId')} onChange={setF('volumeId')} placeholder="Any volume" options={(volumes.data || []).map((v) => ({ value: v.id, label: `Vol ${v.volume} Issue ${v.issue} (${v.year})` }))} />}
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={() => { setFilters({}); setApplied({}); setDrill(null); }}>Reset</Button>
          <Button icon={RefreshCw} loading={loading} onClick={() => { setDrill(null); setApplied(filters); }}>Apply filters</Button>
        </div>
      </div>
      <ErrorBox error={err} />
      {loading && !report ? <Spinner /> : report && (
        <>
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {report.summary.map((s) => (
              <div key={s.label} className="glass rounded-2xl px-3 py-2.5 shadow-sm">
                <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{s.label}</p>
                <p className="text-xl font-semibold text-slate-900">{s.value}</p>
                {s.hint && <p className="text-[11px] text-slate-400">{s.hint}</p>}
              </div>
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            {report.charts.map((c) => (
              <Card key={c.id} title={c.title}>
                <ChartView chart={c} onDrill={(filter, name) => setDrill({ filter, label: `${c.title}: ${name}` })} onExport={logChartExport} exportName={`${report.name}-${c.title}`} />
              </Card>
            ))}
          </div>
          <Card title={`Records (${rows.length})`} actions={drill && <Badge tone="blue" className="gap-1">{drill.label}<button type="button" onClick={() => setDrill(null)} aria-label="Clear drill-down"><X className="h-3 w-3" /></button></Badge>} bodyClass="p-0">
            <Table
              rows={rows}
              rowKey="_i"
              onRowClick={(r) => r.link && nav(r.link)}
              empty="No records match the selected filters"
              columns={report.columns.map((c) => ({ key: c.key, label: c.label, className: c.key === 'title' ? 'min-w-[16rem]' : 'whitespace-nowrap', render: (r) => cellText(r[c.key], c.type) }))}
            />
          </Card>
          <p className="text-xs text-slate-400">Click a bar or slice to drill down to the records; click a record to open it. Turnaround times are computed in working days, excluding weekly off days and government holidays.</p>
        </>
      )}
    </div>
  );
}
