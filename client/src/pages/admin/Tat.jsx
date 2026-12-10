import { useEffect, useState } from 'react';
import { Plus, Save, Trash2 } from 'lucide-react';
import { api } from '../../lib/api';
import { useApi } from '../../lib/hooks';
import { ROLE_LABELS, fmtDate } from '../../lib/format';
import { Button, Card, Checkbox, ErrorBox, Grid, Input, Modal, Notice, PageHeader, Select, Spinner, Tabs, Textarea, useAction } from '../../components/ui';

function TatRow({ t, roles, onSaved }) {
  const [f, setF] = useState(t);
  const [run, busy] = useAction();
  useEffect(() => setF(t), [t]);
  const dirty = JSON.stringify(f) !== JSON.stringify(t);
  const save = () => run(() => api.put(`/tat/${t.id}`, f), `TAT ${t.key} saved`).then(onSaved);
  return (
    <tr className="align-top">
      <td className="px-3 py-2"><p className="font-mono text-xs text-slate-700">{t.key}</p><p className="text-sm">{t.stage}</p></td>
      <td className="px-3 py-2"><input type="number" min="1" className="w-20 rounded border border-slate-300 px-2 py-1 text-sm" value={f.workingDays} onChange={(e) => setF({ ...f, workingDays: Number(e.target.value) })} aria-label="Working days" /></td>
      <td className="px-3 py-2"><input type="number" min="0" className="w-20 rounded border border-slate-300 px-2 py-1 text-sm" value={f.reminderDaysBefore} onChange={(e) => setF({ ...f, reminderDaysBefore: Number(e.target.value) })} aria-label="Reminder days before" /></td>
      <td className="px-3 py-2 text-center"><input type="checkbox" className="h-4 w-4" checked={f.lockOnExpiry} onChange={(e) => setF({ ...f, lockOnExpiry: e.target.checked })} aria-label="Lock on expiry" /></td>
      <td className="px-3 py-2">
        <select className="w-44 rounded border border-slate-300 px-2 py-1 text-sm" value={f.escalateToRole || ''} onChange={(e) => setF({ ...f, escalateToRole: e.target.value || null })} aria-label="Escalate to">
          <option value="">— none —</option>
          {roles.map((r) => <option key={r.code} value={r.code}>{ROLE_LABELS[r.code] || r.name}</option>)}
        </select>
      </td>
      <td className="px-3 py-2 text-center"><input type="checkbox" className="h-4 w-4" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} aria-label="Active" /></td>
      <td className="px-3 py-2 text-right"><Button size="sm" icon={Save} disabled={!dirty} loading={busy} onClick={save}>Save</Button></td>
    </tr>
  );
}

function TatTab() {
  const { data: tats, loading, error, reload } = useApi('/tat');
  const { data: roles } = useApi('/roles');
  const [adding, setAdding] = useState(null);
  const [run, busy] = useAction();
  if (loading && !tats) return <Spinner />;
  const modules = [...new Set((tats || []).map((t) => t.module))];
  const create = () => run(() => api.post('/tat', adding), 'TAT added').then(() => { setAdding(null); reload(); });
  return (
    <div className="space-y-4">
      <Notice>Turnaround times are counted in <b>working days</b> (weekly off days and government holidays excluded). Users are reminded the configured number of working days before the deadline and again when it expires. With <b>Lock on expiry</b>, no further action is possible once the TAT has passed and the task is escalated.</Notice>
      <ErrorBox error={error} />
      <div className="flex justify-end"><Button icon={Plus} variant="secondary" onClick={() => setAdding({ key: '', module: modules[0] || '', stage: '', description: '', workingDays: 3, reminderDaysBefore: 1, lockOnExpiry: false, escalateToRole: '' })}>Add TAT</Button></div>
      {modules.map((m) => (
        <Card key={m} title={m} bodyClass="p-0">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100 text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr><th className="px-3 py-2 text-left">Stage</th><th className="px-3 py-2 text-left">Working days</th><th className="px-3 py-2 text-left">Remind before</th><th className="px-3 py-2">Lock on expiry</th><th className="px-3 py-2 text-left">Escalate to</th><th className="px-3 py-2">Active</th><th /></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tats.filter((t) => t.module === m).map((t) => <TatRow key={t.id} t={t} roles={roles || []} onSaved={reload} />)}
              </tbody>
            </table>
          </div>
        </Card>
      ))}
      <Modal open={!!adding} title="Add TAT" onClose={() => setAdding(null)} footer={<><Button variant="secondary" onClick={() => setAdding(null)}>Cancel</Button><Button loading={busy} onClick={create} disabled={!adding?.key || !adding?.stage}>Add</Button></>}>
        {adding && (
          <div className="space-y-3">
            <Grid cols={2}>
              <Input label="Key" required value={adding.key} onChange={(e) => setAdding({ ...adding, key: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '_') })} hint="Referenced by workflow states, e.g. MS_EIC_SCREENING" />
              <Input label="Module" required value={adding.module} list="tat-modules" onChange={(e) => setAdding({ ...adding, module: e.target.value })} />
              <Input label="Stage" required value={adding.stage} onChange={(e) => setAdding({ ...adding, stage: e.target.value })} />
              <Input label="Working days" type="number" required value={adding.workingDays} onChange={(e) => setAdding({ ...adding, workingDays: e.target.value })} />
              <Input label="Remind days before" type="number" value={adding.reminderDaysBefore} onChange={(e) => setAdding({ ...adding, reminderDaysBefore: e.target.value })} />
              <Select label="Escalate to" value={adding.escalateToRole} onChange={(e) => setAdding({ ...adding, escalateToRole: e.target.value })} placeholder="— none —" options={(roles || []).map((r) => ({ value: r.code, label: ROLE_LABELS[r.code] || r.name }))} />
            </Grid>
            <datalist id="tat-modules">{modules.map((m) => <option key={m} value={m} />)}</datalist>
            <Textarea label="Description" rows={2} value={adding.description} onChange={(e) => setAdding({ ...adding, description: e.target.value })} />
            <Checkbox label="Lock on expiry (no further action after the TAT)" checked={adding.lockOnExpiry} onChange={(e) => setAdding({ ...adding, lockOnExpiry: e.target.checked })} />
          </div>
        )}
      </Modal>
    </div>
  );
}

function HolidaysTab() {
  const { data, loading, error, reload } = useApi('/holidays');
  const [form, setForm] = useState({ date: '', name: '' });
  const [del, setDel] = useState(null);
  const [run, busy] = useAction();
  const add = () => run(() => api.post('/holidays', form), 'Holiday added').then(() => { setForm({ date: '', name: '' }); reload(); });
  const remove = () => run(() => api.del(`/holidays/${del.id}`), 'Holiday removed').then(() => { setDel(null); reload(); });
  if (loading && !data) return <Spinner />;
  const byYear = (data || []).reduce((a, h) => { const y = new Date(h.date).getUTCFullYear(); (a[y] ||= []).push(h); return a; }, {});
  return (
    <div className="space-y-4">
      <ErrorBox error={error} />
      <Card title="Add government holiday">
        <div className="grid gap-3 sm:grid-cols-[12rem_1fr_auto] sm:items-end">
          <Input label="Date" type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
          <Input label="Name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Button icon={Plus} loading={busy} disabled={!form.date || !form.name} onClick={add}>Add</Button>
        </div>
      </Card>
      {Object.entries(byYear).sort(([a], [b]) => b - a).map(([y, list]) => (
        <Card key={y} title={`${y} (${list.length})`} bodyClass="p-0">
          <ul className="divide-y divide-slate-100">
            {list.map((h) => (
              <li key={h.id} className="flex items-center gap-3 px-4 py-2 text-sm">
                <span className="w-28 text-slate-500">{fmtDate(h.date)}</span>
                <span className="flex-1">{h.name}</span>
                <Button size="sm" variant="ghost" icon={Trash2} onClick={() => setDel(h)} title="Remove" />
              </li>
            ))}
          </ul>
        </Card>
      ))}
      <Modal open={!!del} title="Remove holiday" onClose={() => setDel(null)} size="sm" footer={<><Button variant="secondary" onClick={() => setDel(null)}>Cancel</Button><Button variant="danger" loading={busy} onClick={remove}>Remove</Button></>}>
        <p className="text-sm">Remove "{del?.name}" on {fmtDate(del?.date)}? Deadlines computed from now on will treat it as a working day.</p>
      </Modal>
    </div>
  );
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function SettingsTab() {
  const { data, loading, error, reload } = useApi('/settings');
  const [s, setS] = useState(null);
  const [run, busy] = useAction();
  useEffect(() => {
    if (data) setS({ weeklyOffDays: data.weeklyOffDays || [0], journalName: data.journalName || '', abstractTitleMaxLength: data.abstractTitleMaxLength ?? 250, manuscriptSubmissionWindow: data.manuscriptSubmissionWindow || { from: '', to: '', note: '' } });
  }, [data]);
  if (loading || !s) return <Spinner />;
  const save = (key, value) => run(() => api.put(`/settings/${key}`, { value }), 'Setting saved').then(reload);
  const toggleDay = (d) => setS({ ...s, weeklyOffDays: s.weeklyOffDays.includes(d) ? s.weeklyOffDays.filter((x) => x !== d) : [...s.weeklyOffDays, d].sort() });
  const w = s.manuscriptSubmissionWindow;
  return (
    <div className="space-y-4">
      <ErrorBox error={error} />
      <Card title="Weekly off days" actions={<Button size="sm" loading={busy} onClick={() => save('weeklyOffDays', s.weeklyOffDays)}>Save</Button>}>
        <p className="mb-3 text-sm text-slate-500">Excluded from all working-day TAT calculations and reports.</p>
        <div className="flex flex-wrap gap-4">{DAYS.map((d, i) => <Checkbox key={d} label={d} checked={s.weeklyOffDays.includes(i)} onChange={() => toggleDay(i)} />)}</div>
      </Card>
      <Card title="Manuscript submission timeline" actions={<Button size="sm" loading={busy} onClick={() => save('manuscriptSubmissionWindow', w)}>Save</Button>}>
        <p className="mb-3 text-sm text-slate-500">Shown on the portal. Authors can still submit at any time regardless of this timeline.</p>
        <Grid cols={2}>
          <Input label="From" type="date" value={w.from || ''} onChange={(e) => setS({ ...s, manuscriptSubmissionWindow: { ...w, from: e.target.value } })} />
          <Input label="To" type="date" value={w.to || ''} onChange={(e) => setS({ ...s, manuscriptSubmissionWindow: { ...w, to: e.target.value } })} />
        </Grid>
        <Textarea className="mt-3" label="Note" rows={2} value={w.note || ''} onChange={(e) => setS({ ...s, manuscriptSubmissionWindow: { ...w, note: e.target.value } })} />
      </Card>
      <Grid cols={2}>
        <Card title="Journal name" actions={<Button size="sm" loading={busy} onClick={() => save('journalName', s.journalName)}>Save</Button>}>
          <Input value={s.journalName} onChange={(e) => setS({ ...s, journalName: e.target.value })} />
        </Card>
        <Card title="Abstract title character limit" actions={<Button size="sm" loading={busy} onClick={() => save('abstractTitleMaxLength', Number(s.abstractTitleMaxLength))}>Save</Button>}>
          <Input type="number" min="20" value={s.abstractTitleMaxLength} onChange={(e) => setS({ ...s, abstractTitleMaxLength: e.target.value })} />
        </Card>
      </Grid>
    </div>
  );
}

export default function Tat() {
  const [tab, setTab] = useState('tat');
  return (
    <div>
      <PageHeader title="TAT, holidays & settings" subtitle="Configure turnaround times, the working-day calendar and system settings" />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'tat', label: 'Turnaround times' }, { value: 'holidays', label: 'Holidays' }, { value: 'settings', label: 'System settings' }]} />
      {tab === 'tat' && <TatTab />}
      {tab === 'holidays' && <HolidaysTab />}
      {tab === 'settings' && <SettingsTab />}
    </div>
  );
}
