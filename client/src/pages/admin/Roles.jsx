import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { api } from '../../lib/api';
import { useApi } from '../../lib/hooks';
import { humanize } from '../../lib/format';
import { Badge, Button, Card, Checkbox, ErrorBox, Input, Modal, Notice, PageHeader, Spinner, Textarea, cx, useAction } from '../../components/ui';

const ACTIONS = ['create', 'read', 'update', 'delete'];

export default function Roles() {
  const { data: roles, loading, error, reload } = useApi('/roles');
  const { data: perms } = useApi('/permissions');
  const [selectedId, setSelectedId] = useState(null);
  const [form, setForm] = useState(null);
  const [creating, setCreating] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [run, busy] = useAction();

  const selected = roles?.find((r) => r.id === selectedId) || roles?.[0];
  useEffect(() => {
    if (selected) setForm({ name: selected.name, description: selected.description || '', active: selected.active, permissionIds: selected.permissions.map((p) => p.permissionId) });
  }, [selected?.id, roles]); // eslint-disable-line react-hooks/exhaustive-deps

  const modules = useMemo(() => [...new Set((perms || []).map((p) => p.module))], [perms]);
  const permId = (m, a) => perms?.find((p) => p.module === m && p.action === a)?.id;
  const toggle = (id) => setForm((f) => ({ ...f, permissionIds: f.permissionIds.includes(id) ? f.permissionIds.filter((x) => x !== id) : [...f.permissionIds, id] }));
  const toggleRow = (m) => {
    const ids = ACTIONS.map((a) => permId(m, a)).filter(Boolean);
    const all = ids.every((id) => form.permissionIds.includes(id));
    setForm((f) => ({ ...f, permissionIds: all ? f.permissionIds.filter((x) => !ids.includes(x)) : [...new Set([...f.permissionIds, ...ids])] }));
  };

  const save = () => run(() => api.put(`/roles/${selected.id}`, form), 'Role saved').then(reload);
  const create = () => run(() => api.post('/roles', creating), 'Role created').then((r) => { setCreating(null); setSelectedId(r.id); reload(); });
  const del = () => run(() => api.del(`/roles/${selected.id}`), 'Role deleted').then(() => { setConfirmDelete(false); setSelectedId(null); reload(); }).catch(() => setConfirmDelete(false));

  if (loading && !roles) return <Spinner />;
  return (
    <div>
      <PageHeader title="Roles & permissions" subtitle="Define roles and the module permissions (create, read, update, delete) each role grants" actions={<Button icon={Plus} onClick={() => setCreating({ code: '', name: '', description: '' })}>New role</Button>} />
      <ErrorBox error={error} />
      <div className="grid gap-4 lg:grid-cols-[18rem_1fr]">
        <Card title="Roles" bodyClass="p-2">
          <ul className="space-y-0.5">
            {(roles || []).map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => setSelectedId(r.id)} className={cx('flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm', selected?.id === r.id ? 'bg-brand-50 text-brand-700' : 'hover:bg-white/70')}>
                  <span className={cx(!r.active && 'text-slate-400 line-through')}>{r.name}</span>
                  <span className="text-xs text-slate-400">{r._count.users} user{r._count.users === 1 ? '' : 's'}</span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
        {selected && form && (
          <Card title={<span className="flex items-center gap-2">{selected.name} <Badge>{selected.code}</Badge>{selected.isSystem && <Badge tone="purple">System role</Badge>}</span>}
            actions={<>
              {!selected.isSystem && <Button variant="danger" size="sm" icon={Trash2} onClick={() => setConfirmDelete(true)}>Delete</Button>}
              <Button size="sm" loading={busy} onClick={save}>Save</Button>
            </>}>
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Input label="Name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                <div className="pt-6"><Checkbox label="Active" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /></div>
              </div>
              <Textarea label="Description" rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              {selected.isSystem && <Notice>System roles are referenced by workflows and cannot be deleted. They can be deactivated.</Notice>}
              {selected.code === 'SYSTEM_ADMIN' && <Notice tone="amber">The System Administrator always has full access regardless of the matrix below.</Notice>}
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="min-w-full text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                    <tr><th className="px-3 py-2 text-left">Module</th>{ACTIONS.map((a) => <th key={a} className="px-3 py-2 text-center">{a}</th>)}<th className="px-3 py-2 text-center">All</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {modules.map((m) => {
                      const ids = ACTIONS.map((a) => permId(m, a)).filter(Boolean);
                      return (
                        <tr key={m}>
                          <td className="px-3 py-2 font-medium">{humanize(m)}</td>
                          {ACTIONS.map((a) => {
                            const id = permId(m, a);
                            return <td key={a} className="px-3 py-2 text-center">{id ? <input type="checkbox" className="h-4 w-4" checked={form.permissionIds.includes(id)} onChange={() => toggle(id)} aria-label={`${m} ${a}`} /> : '—'}</td>;
                          })}
                          <td className="px-3 py-2 text-center"><input type="checkbox" className="h-4 w-4" checked={ids.length > 0 && ids.every((id) => form.permissionIds.includes(id))} onChange={() => toggleRow(m)} aria-label={`all ${m}`} /></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-slate-500">Workflow actions (screening, review, endorsement…) are governed by the role's assignment in the workflow configuration; the matrix above controls the administrative modules.</p>
            </div>
          </Card>
        )}
      </div>
      <Modal open={!!creating} title="New role" onClose={() => setCreating(null)} size="sm"
        footer={<><Button variant="secondary" onClick={() => setCreating(null)}>Cancel</Button><Button loading={busy} onClick={create}>Create</Button></>}>
        {creating && (
          <div className="space-y-3">
            <Input label="Code" required value={creating.code} onChange={(e) => setCreating({ ...creating, code: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '_') })} hint="Upper-case identifier, e.g. DATA_ANALYST" />
            <Input label="Name" required value={creating.name} onChange={(e) => setCreating({ ...creating, name: e.target.value })} />
            <Textarea label="Description" rows={2} value={creating.description} onChange={(e) => setCreating({ ...creating, description: e.target.value })} />
          </div>
        )}
      </Modal>
      <Modal open={confirmDelete} title="Delete role" onClose={() => setConfirmDelete(false)} size="sm"
        footer={<><Button variant="secondary" onClick={() => setConfirmDelete(false)}>Cancel</Button><Button variant="danger" loading={busy} onClick={del}>Delete</Button></>}>
        <p className="text-sm">Delete the role "{selected?.name}"? Roles that are still assigned to users cannot be deleted.</p>
      </Modal>
    </div>
  );
}
