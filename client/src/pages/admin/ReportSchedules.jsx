import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { api } from '../../lib/api';
import { useApi } from '../../lib/hooks';
import { ROLE_LABELS, fmtDateTime, humanize } from '../../lib/format';
import { Badge, Button, Card, ErrorBox, Grid, Modal, Notice, PageHeader, Select, Spinner, Table, useAction } from '../../components/ui';

export default function ReportSchedules() {
  const { data, loading, error, reload } = useApi('/report-schedules');
  const { data: reports } = useApi('/reports', { all: 'true' });
  const { data: roles } = useApi('/roles');
  const [form, setForm] = useState(null);
  const [del, setDel] = useState(null);
  const [run, busy] = useAction();
  const reportName = (c) => reports?.find((r) => r.code === c)?.name || c;
  const create = () => run(() => api.post('/report-schedules', form), 'Schedule created').then(() => { setForm(null); reload(); });
  const remove = () => run(() => api.del(`/report-schedules/${del.id}`), 'Schedule deleted').then(() => { setDel(null); reload(); });
  const columns = [
    { key: 'reportCode', label: 'Report', render: (s) => reportName(s.reportCode) },
    { key: 'roleCode', label: 'Sent to role', render: (s) => ROLE_LABELS[s.roleCode] || s.roleCode },
    { key: 'frequency', label: 'Frequency', render: (s) => <Badge tone="blue">{humanize(s.frequency)}</Badge> },
    { key: 'format', label: 'Format', render: (s) => s.format.toUpperCase() },
    { key: 'lastRunAt', label: 'Last sent', render: (s) => (s.lastRunAt ? fmtDateTime(s.lastRunAt) : 'Not yet') },
    { key: 'active', label: 'Status', render: (s) => <Badge tone={s.active ? 'green' : 'gray'}>{s.active ? 'Active' : 'Paused'}</Badge> },
    { key: 'a', label: '', className: 'text-right', render: (s) => <Button size="sm" variant="ghost" icon={Trash2} title="Delete" onClick={() => setDel(s)} /> },
  ];
  return (
    <div>
      <PageHeader title="Scheduled reports" subtitle="Generate a defined report at a defined frequency and email it to every holder of a nominated role" actions={<Button icon={Plus} onClick={() => setForm({ reportCode: '', roleCode: '', frequency: 'WEEKLY', format: 'xlsx' })}>New schedule</Button>} />
      <ErrorBox error={error} />
      <Card bodyClass="p-0">{loading && !data ? <Spinner /> : <Table columns={columns} rows={data || []} empty="No scheduled reports" />}</Card>
      <Modal open={!!form} title="New scheduled report" onClose={() => setForm(null)}
        footer={<><Button variant="secondary" onClick={() => setForm(null)}>Cancel</Button><Button loading={busy} disabled={!form?.reportCode || !form?.roleCode} onClick={create}>Create</Button></>}>
        {form && (
          <div className="space-y-4">
            <Grid cols={2}>
              <Select label="Report" required value={form.reportCode} onChange={(e) => setForm({ ...form, reportCode: e.target.value })} options={(reports || []).map((r) => ({ value: r.code, label: r.name }))} />
              <Select label="Email to role" required value={form.roleCode} onChange={(e) => setForm({ ...form, roleCode: e.target.value })} options={(roles || []).map((r) => ({ value: r.code, label: ROLE_LABELS[r.code] || r.name }))} />
              <Select label="Frequency" required placeholder={false} value={form.frequency} onChange={(e) => setForm({ ...form, frequency: e.target.value })} options={['DAILY', 'WEEKLY', 'MONTHLY'].map((f) => ({ value: f, label: humanize(f) }))} />
              <Select label="Format" required placeholder={false} value={form.format} onChange={(e) => setForm({ ...form, format: e.target.value })} options={[{ value: 'xlsx', label: 'Excel (.xlsx)' }, { value: 'pdf', label: 'PDF' }, { value: 'pptx', label: 'PowerPoint (.pptx)' }]} />
            </Grid>
            <Notice>Each recipient receives the report generated with their own role-based access, so records they are not permitted to see are never included.</Notice>
          </div>
        )}
      </Modal>
      <Modal open={!!del} title="Delete schedule" onClose={() => setDel(null)} size="sm" footer={<><Button variant="secondary" onClick={() => setDel(null)}>Cancel</Button><Button variant="danger" loading={busy} onClick={remove}>Delete</Button></>}>
        <p className="text-sm">Stop emailing "{del && reportName(del.reportCode)}" to {del && (ROLE_LABELS[del.roleCode] || del.roleCode)}?</p>
      </Modal>
    </div>
  );
}
