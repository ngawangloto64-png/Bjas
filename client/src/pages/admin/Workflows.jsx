import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Pencil, Plus } from 'lucide-react';
import { api } from '../../lib/api';
import { useApi } from '../../lib/hooks';
import { Badge, Button, Card, Checkbox, ErrorBox, Grid, Input, Modal, MultiSelect, Notice, PageHeader, Select, Spinner, Tabs, cx, useAction } from '../../components/ui';

const CONTEXT_TOKENS = ['owner', 'handler', 'assignee', 'copyeditor', 'publisher', 'system',
  'committee:LRTC:CHAIR', 'committee:LRTC:MS', 'committee:LRTC:MEMBER', 'committee:LRAC:CHAIR', 'committee:LRAC:MS', 'committee:LRAC:MEMBER', 'committee:ABSTRACT:CHAIR', 'committee:ABSTRACT:MEMBER'];
const NOTIFY_TOKENS = ['owner', 'editors', 'handler', 'reviewers', 'copyeditors', 'publishers', 'committee:LRTC:ALL', 'committee:LRTC:CHAIR', 'committee:LRTC:MS', 'committee:LRAC:ALL', 'committee:LRAC:CHAIR', 'committee:LRAC:MS', 'committee:ABSTRACT:ALL', 'committee:ABSTRACT:CHAIR'];

function StateModal({ state, roleTokens, tats, onClose, onSaved }) {
  const [f, setF] = useState(state);
  const [run, busy] = useAction();
  const save = () => run(() => api.put(`/workflows/states/${state.id}`, f), 'State saved').then(() => { onSaved(); onClose(); });
  return (
    <Modal open onClose={onClose} title={`State ${state.code}`} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>Save</Button></>}>
      <div className="space-y-3">
        <Input label="Internal label" required value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} hint="Shown to editors, committees and staff" />
        <Input label="Public label" value={f.publicLabel || ''} onChange={(e) => setF({ ...f, publicLabel: e.target.value })} hint="Shown to the author/applicant when tracking status" />
        <Input label="Task assignee role" list="wf-role-tokens" value={f.assigneeRole || ''} onChange={(e) => setF({ ...f, assigneeRole: e.target.value })} hint="Role code or context token (owner, handler, committee:LRTC:MS …). Leave blank for no task." />
        <datalist id="wf-role-tokens">{roleTokens.map((r) => <option key={r} value={r} />)}</datalist>
        <Select label="Turnaround time (TAT)" value={f.tatKey || ''} onChange={(e) => setF({ ...f, tatKey: e.target.value })} placeholder="— no TAT —"
          options={[...tats.map((t) => ({ value: t.key, label: `${t.key} – ${t.stage} (${t.workingDays} days)` })), ...(f.tatKey && !tats.some((t) => t.key === f.tatKey) ? [{ value: f.tatKey, label: `${f.tatKey} (dynamic template)` }] : [])]}
          hint="Templates such as MS_AUTHOR_REVISION_{revisionType} are resolved from the record at run time" />
      </div>
    </Modal>
  );
}

function TransitionModal({ transition, workflow, roleTokens, registry, onClose, onSaved }) {
  const isNew = !transition.id;
  const [f, setF] = useState({ allowedRoles: [], guards: [], effects: [], notifyTargets: [], requiresRemarks: false, active: true, sortOrder: 0, ...transition });
  const [err, setErr] = useState(null);
  const [run, busy] = useAction();
  const stateOpts = workflow.states.map((s) => ({ value: s.code, label: `${s.code} – ${s.label}` }));
  const save = async () => {
    setErr(null);
    if (!f.fromState || !f.toState || !f.action || !f.label) return setErr('From state, action, label and to state are required');
    if (!f.allowedRoles.length) return setErr('Add at least one allowed role');
    const call = isNew ? api.post(`/workflows/${workflow.id}/transitions`, f) : api.put(`/workflows/transitions/${transition.id}`, f);
    await run(() => call, 'Transition saved').then(() => { onSaved(); onClose(); }).catch((e) => setErr(e.message));
  };
  return (
    <Modal open onClose={onClose} title={isNew ? 'Add transition' : `Transition ${transition.fromState} · ${transition.action}`} size="lg"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>Save</Button></>}>
      <div className="space-y-4">
        <Grid cols={2}>
          <Select label="From state" required disabled={!isNew} value={f.fromState || ''} onChange={(e) => setF({ ...f, fromState: e.target.value })} options={stateOpts} />
          <Select label="To state" required value={f.toState || ''} onChange={(e) => setF({ ...f, toState: e.target.value })} options={stateOpts} />
          <Input label="Action code" required disabled={!isNew} value={f.action || ''} onChange={(e) => setF({ ...f, action: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '_') })} />
          <Input label="Button label" required value={f.label || ''} onChange={(e) => setF({ ...f, label: e.target.value })} />
        </Grid>
        <MultiSelect label="Allowed roles" required options={roleTokens.map((r) => ({ id: r, label: r }))} value={f.allowedRoles} onChange={(v) => setF({ ...f, allowedRoles: v })} hint="Active role codes and/or context tokens (owner = submitter, handler = handling editor, committee:X:ROLE)" />
        <Grid cols={2}>
          <MultiSelect label="Guards (validations)" options={registry.guards.map((g) => ({ id: g, label: g }))} value={f.guards} onChange={(v) => setF({ ...f, guards: v })} />
          <MultiSelect label="Effects (automations)" options={registry.effects.map((g) => ({ id: g, label: g }))} value={f.effects} onChange={(v) => setF({ ...f, effects: v })} />
        </Grid>
        <MultiSelect label="Notify" options={[...new Set([...NOTIFY_TOKENS, ...roleTokens.filter((r) => /^[A-Z_]+$/.test(r)).map((r) => `role:${r}`), ...f.notifyTargets])].map((n) => ({ id: n, label: n }))} value={f.notifyTargets} onChange={(v) => setF({ ...f, notifyTargets: v })} hint="Email + in-system notification on this transition. Actor identities are never included." />
        <div className="flex flex-wrap gap-6">
          <Checkbox label="Requires remarks" checked={f.requiresRemarks} onChange={(e) => setF({ ...f, requiresRemarks: e.target.checked })} />
          <Checkbox label="Active" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />
          <div className="w-28"><Input label="Order" type="number" value={f.sortOrder} onChange={(e) => setF({ ...f, sortOrder: Number(e.target.value) })} /></div>
        </div>
        {err && <Notice tone="red">{err}</Notice>}
      </div>
    </Modal>
  );
}

function FlowView({ wf }) {
  return (
    <div className="overflow-x-auto">
      <ol className="flex min-w-max items-stretch gap-2 pb-2">
        {wf.states.map((s, i) => {
          const outs = wf.transitions.filter((t) => t.fromState === s.code && t.active && t.toState !== s.code);
          return (
            <li key={s.code} className="flex items-start gap-2">
              <div className={cx('w-48 rounded-lg border p-3', s.isFinal ? 'border-slate-300 bg-slate-50' : s.isInitial ? 'border-saffron-400 bg-amber-50' : 'border-brand-200 bg-brand-50/60')}>
                <p className="font-mono text-[11px] text-slate-500">{s.code}</p>
                <p className="text-sm font-semibold text-slate-800">{s.label}</p>
                {s.assigneeRole && <p className="mt-1 text-[11px] text-slate-500">Task: {s.assigneeRole}{s.tatKey ? ` · TAT ${s.tatKey}` : ''}</p>}
                {outs.length > 0 && (
                  <ul className="mt-2 space-y-0.5 border-t border-slate-200 pt-1.5">
                    {outs.map((t) => <li key={t.id} className="text-[11px] text-slate-600"><span className="font-medium">{t.label}</span> → {t.toState}</li>)}
                  </ul>
                )}
              </div>
              {i < wf.states.length - 1 && <ArrowRight className="mt-6 h-4 w-4 shrink-0 text-slate-300" />}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export default function Workflows() {
  const { data, loading, error, reload } = useApi('/workflows');
  const { data: roles } = useApi('/roles');
  const { data: tats } = useApi('/tat');
  const [code, setCode] = useState(null);
  const [view, setView] = useState('flow');
  const [editState, setEditState] = useState(null);
  const [editTransition, setEditTransition] = useState(null);
  const wf = data?.definitions.find((d) => d.code === code) || data?.definitions[0];
  const roleTokens = useMemo(() => [...(roles || []).map((r) => r.code), ...CONTEXT_TOKENS], [roles]);
  useEffect(() => { if (wf && !code) setCode(wf.code); }, [wf, code]);
  if (loading && !data) return <Spinner />;
  const grouped = wf ? wf.states.map((s) => ({ state: s, list: wf.transitions.filter((t) => t.fromState === s.code) })).filter((g) => g.list.length) : [];
  return (
    <div>
      <PageHeader title="Workflow configuration" subtitle="States, transitions, permitted roles, validations, automations, notifications and TATs are configured here – no code change required" />
      <ErrorBox error={error} />
      <Tabs value={wf?.code} onChange={setCode} tabs={(data?.definitions || []).map((d) => ({ value: d.code, label: d.name }))} />
      {wf && (
        <div className="space-y-4">
          <p className="text-sm text-slate-500">{wf.description}</p>
          <div className="flex gap-2">
            {[['flow', 'Flow'], ['states', 'States'], ['transitions', 'Transitions']].map(([v, l]) => <Button key={v} size="sm" variant={view === v ? 'primary' : 'secondary'} onClick={() => setView(v)}>{l}</Button>)}
          </div>
          {view === 'flow' && <Card title="State flow"><FlowView wf={wf} /></Card>}
          {view === 'states' && (
            <Card title="States" bodyClass="p-0">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-100 text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-2 text-left">Code</th><th className="px-3 py-2 text-left">Label</th><th className="px-3 py-2 text-left">Public label</th><th className="px-3 py-2 text-left">Assignee</th><th className="px-3 py-2 text-left">TAT</th><th /></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {wf.states.map((s) => (
                      <tr key={s.id}>
                        <td className="px-3 py-2 font-mono text-xs">{s.code}{s.isInitial && <Badge tone="amber" className="ml-1">initial</Badge>}{s.isFinal && <Badge className="ml-1">final</Badge>}</td>
                        <td className="px-3 py-2">{s.label}</td>
                        <td className="px-3 py-2 text-slate-600">{s.publicLabel}</td>
                        <td className="px-3 py-2 font-mono text-xs">{s.assigneeRole || '—'}</td>
                        <td className="px-3 py-2 font-mono text-xs">{s.tatKey || '—'}</td>
                        <td className="px-3 py-2 text-right"><Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEditState(s)} title="Edit" /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
          {view === 'transitions' && (
            <div className="space-y-4">
              <div className="flex justify-end"><Button icon={Plus} onClick={() => setEditTransition({ fromState: wf.states[0]?.code })}>Add transition</Button></div>
              {grouped.map(({ state, list }) => (
                <Card key={state.code} title={<span>From <span className="font-mono">{state.code}</span> <span className="font-normal text-slate-500">– {state.label}</span></span>} bodyClass="p-0">
                  <ul className="divide-y divide-slate-100">
                    {list.map((t) => (
                      <li key={t.id} className={cx('flex flex-wrap items-start gap-3 px-4 py-3 text-sm', !t.active && 'opacity-50')}>
                        <div className="min-w-[14rem] flex-1">
                          <p className="font-medium text-slate-800">{t.label} <span className="font-mono text-xs text-slate-400">{t.action}</span></p>
                          <p className="text-xs text-slate-500">→ {t.toState}{t.requiresRemarks ? ' · remarks required' : ''}{!t.active ? ' · inactive' : ''}</p>
                          <div className="mt-1 flex flex-wrap gap-1">{t.allowedRoles.map((r) => <Badge key={r} tone="blue">{r}</Badge>)}</div>
                        </div>
                        <div className="min-w-[12rem] flex-1 space-y-1 text-xs text-slate-500">
                          {t.guards.length > 0 && <p><span className="font-medium text-slate-600">Guards:</span> {t.guards.join(', ')}</p>}
                          {t.effects.length > 0 && <p><span className="font-medium text-slate-600">Effects:</span> {t.effects.join(', ')}</p>}
                          {t.notifyTargets.length > 0 && <p><span className="font-medium text-slate-600">Notify:</span> {t.notifyTargets.join(', ')}</p>}
                        </div>
                        <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEditTransition(t)} title="Edit" />
                      </li>
                    ))}
                  </ul>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}
      {editState && <StateModal state={editState} roleTokens={roleTokens} tats={tats || []} onClose={() => setEditState(null)} onSaved={reload} />}
      {editTransition && wf && <TransitionModal transition={editTransition} workflow={wf} roleTokens={roleTokens} registry={data.registry} onClose={() => setEditTransition(null)} onSaved={reload} />}
    </div>
  );
}
