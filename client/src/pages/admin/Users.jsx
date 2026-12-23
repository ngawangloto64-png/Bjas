import { useEffect, useState } from 'react';
import { KeyRound, Pencil, Plus, Power, Trash2 } from 'lucide-react';
import { api } from '../../lib/api';
import { useApi, useMaster } from '../../lib/hooks';
import { ROLE_LABELS } from '../../lib/format';
import { useAuth } from '../../lib/auth';
import {
  Badge, Button, Card, ErrorBox, Grid, Input, Modal, MultiSelect, Notice, PageHeader, Pager, PhoneInput, Select, Spinner, Table, useAction, FilterBar,
} from '../../components/ui';
import { IdentityFields } from '../../components/workflow';

const NEEDS_SPEC = ['REVIEWER', 'EDITORIAL_BOARD'];

function RolePicker({ roles, value, onChange }) {
  return (
    <MultiSelect label="Roles" required options={roles.map((r) => ({ id: r.code, label: ROLE_LABELS[r.code] || r.name }))} value={value} onChange={onChange} placeholder="Assign one or more roles" />
  );
}

function CreateUser({ open, onClose, roles, onSaved }) {
  const cats = useMaster('CATEGORY');
  const [identity, setIdentity] = useState({});
  const [roleCodes, setRoleCodes] = useState([]);
  const [spec, setSpec] = useState([]);
  const [err, setErr] = useState(null);
  const [run, busy] = useAction();
  useEffect(() => { if (open) { setIdentity({}); setRoleCodes([]); setSpec([]); setErr(null); } }, [open]);
  const needSpec = roleCodes.some((r) => NEEDS_SPEC.includes(r));
  const save = async () => {
    setErr(null);
    if (identity.isBhutanese == null) return setErr('Select whether the user is Bhutanese');
    if (!roleCodes.length) return setErr('Assign at least one role');
    if (needSpec && !spec.length) return setErr('Reviewers and Editorial Board Members need at least one area of specialisation');
    await run(() => api.post('/users', { ...identity, roles: roleCodes, specialisationIds: spec }), 'User created – account details emailed').then(() => { onSaved(); onClose(); }).catch((e) => { setErr(e.message); if (/manually/.test(e.message || '')) setIdentity((v) => ({ ...v, cidNotFound: true })); });
  };
  return (
    <Modal open={open} onClose={onClose} title="Create user" size="lg"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>Create user</Button></>}>
      <div className="space-y-5">
        <IdentityFields value={identity} onChange={setIdentity} splitName allowManualCid />
        <RolePicker roles={roles} value={roleCodes} onChange={setRoleCodes} />
        {needSpec && <MultiSelect label="Areas of specialisation" required options={cats} value={spec} onChange={setSpec} hint="The user appears in the reviewer/editor assignment list for these categories" />}
        <Notice>For Bhutanese users the CID is validated against DCRC and employee details are fetched from ZESt. If DCRC cannot find the CID, you can enter the name manually – the user is then marked as not DCRC-verified. A temporary password is emailed and must be changed at first login.</Notice>
        {err && <Notice tone="red">{err}</Notice>}
      </div>
    </Modal>
  );
}

function EditUser({ user, onClose, roles, onSaved }) {
  const cats = useMaster('CATEGORY');
  const [form, setForm] = useState(null);
  const [err, setErr] = useState(null);
  const [run, busy] = useAction();
  useEffect(() => {
    if (user) {
      setForm({ ...user, roles: user.roles || [], specialisationIds: (user.specialisations || []).map((s) => s.id) });
      setErr(null);
    }
  }, [user]);
  if (!user || !form) return null;
  const locked = new Set(user.lockedFields || []);
  const set = (p) => setForm((f) => ({ ...f, ...p }));
  const field = (key, label, extra = {}) => (
    <Input label={label} value={form[key] || ''} readOnly={locked.has(key)} hint={locked.has(key) ? 'Retrieved from NDI/DCRC/ZESt – not editable' : undefined} onChange={(e) => set({ [key]: e.target.value })} {...extra} />
  );
  const needSpec = form.roles.some((r) => NEEDS_SPEC.includes(r));
  const save = async () => {
    setErr(null);
    if (!form.roles.length) return setErr('Assign at least one role');
    if (needSpec && !form.specialisationIds.length) return setErr('Reviewers and Editorial Board Members need at least one area of specialisation');
    const body = {
      email: form.email, roles: form.roles, specialisationIds: form.specialisationIds,
      ...Object.fromEntries(['firstName', 'middleName', 'lastName', 'affiliation', 'agency', 'division', 'designation', 'country', 'contactCountryCode', 'contactNumber', 'highestQualification', 'qualification', 'orcid'].filter((k) => !locked.has(k)).map((k) => [k, form[k] ?? null])),
    };
    await run(() => api.put(`/users/${user.id}`, body), 'User updated').then(() => { onSaved(); onClose(); }).catch((e) => setErr(e.message));
  };
  return (
    <Modal open={!!user} onClose={onClose} title={`Edit ${user.name}`} size="lg"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>Save changes</Button></>}>
      <div className="space-y-4">
        <Grid cols={2}>
          {user.isBhutanese ? (<>
            {field('cid', 'CID', { readOnly: true })}
            {field('name', 'Name', { readOnly: true })}
          </>) : (<>
            {field('firstName', 'First name')}
            {field('middleName', 'Middle name')}
            {field('lastName', 'Last name')}
          </>)}
          {field('email', 'Email', { type: 'email' })}
          {field('country', 'Country')}
          {field('agency', 'Agency')}
          {field('division', 'Division')}
          {field('designation', 'Designation')}
          {field('affiliation', 'Affiliation')}
          {field('orcid', 'ORCID iD')}
          <PhoneInput code={form.contactCountryCode} number={form.contactNumber} onChange={({ code, number }) => set({ contactCountryCode: code, contactNumber: number })} />
        </Grid>
        <RolePicker roles={roles} value={form.roles} onChange={(v) => set({ roles: v })} />
        <MultiSelect label="Areas of specialisation" required={needSpec} options={cats} value={form.specialisationIds} onChange={(v) => set({ specialisationIds: v })} />
        {err && <Notice tone="red">{err}</Notice>}
      </div>
    </Modal>
  );
}

export default function Users() {
  const { user: me } = useAuth();
  const [filters, setFilters] = useState({ q: '', role: '', active: '' });
  const [page, setPage] = useState(1);
  const params = { ...filters, page, pageSize: 25 };
  const { data, loading, error, reload } = useApi('/users', params);
  const { data: roles } = useApi('/roles');
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [run, busy] = useAction();
  const setF = (p) => { setPage(1); setFilters((f) => ({ ...f, ...p })); };

  const doConfirm = async () => {
    const { type, user } = confirm;
    if (type === 'status') await run(() => api.post(`/users/${user.id}/status`, { active: !user.active }), user.active ? 'User deactivated' : 'User activated');
    if (type === 'reset') await run(() => api.post(`/users/${user.id}/reset-password`), 'Temporary password emailed to the user');
    if (type === 'delete') await run(() => api.del(`/users/${user.id}`), 'User deleted');
    setConfirm(null);
    reload();
  };

  const columns = [
    { key: 'name', label: 'Name', render: (u) => <div><p className="font-medium text-slate-800">{u.name}</p><p className="text-xs text-slate-500">{u.agency || u.affiliation || u.country}</p></div> },
    { key: 'email', label: 'Email' },
    { key: 'cid', label: 'CID', render: (u) => (u.cid ? <div>{u.cid}{u.isBhutanese && u.identitySource === 'MANUAL' && <div><Badge tone="amber">Not DCRC-verified</Badge></div>}</div> : <span className="text-slate-400">—</span>) },
    { key: 'roles', label: 'Roles', render: (u) => <div className="flex max-w-xs flex-wrap gap-1">{u.roles.map((r) => <Badge key={r} tone="blue">{ROLE_LABELS[r] || r}</Badge>)}</div> },
    { key: 'spec', label: 'Specialisation', render: (u) => <span className="text-xs text-slate-600">{u.specialisations.map((s) => s.label).join(', ') || '—'}</span> },
    { key: 'active', label: 'Status', render: (u) => <Badge tone={u.active ? 'green' : 'red'}>{u.active ? 'Active' : 'Inactive'}</Badge> },
    {
      key: 'actions', label: '', className: 'text-right whitespace-nowrap', render: (u) => (
        <div className="flex justify-end gap-1">
          <Button size="sm" variant="ghost" icon={Pencil} title="Edit" onClick={() => setEditing(u)} />
          <Button size="sm" variant="ghost" icon={KeyRound} title="Reset password" onClick={() => setConfirm({ type: 'reset', user: u })} />
          {u.id !== me?.id && <Button size="sm" variant="ghost" icon={Power} title={u.active ? 'Deactivate' : 'Activate'} onClick={() => setConfirm({ type: 'status', user: u })} />}
          {u.id !== me?.id && <Button size="sm" variant="ghost" icon={Trash2} title="Delete" onClick={() => setConfirm({ type: 'delete', user: u })} />}
        </div>
      ),
    },
  ];

  const confirmText = confirm && {
    status: confirm.user.active ? `Deactivate ${confirm.user.name}? They will no longer be able to sign in. Historical records are retained.` : `Activate ${confirm.user.name}?`,
    reset: `Reset the password of ${confirm.user.name}? A temporary password will be emailed and must be changed at next login.`,
    delete: `Permanently delete ${confirm.user.name}? This is only possible for users without any historical records – otherwise deactivate the user instead.`,
  }[confirm.type];

  return (
    <div>
      <PageHeader title="Users" subtitle="Create users, assign roles and specialisations, activate or deactivate accounts" actions={<Button icon={Plus} onClick={() => setCreating(true)}>Create user</Button>} />
      <Card>
        <FilterBar plain cols="sm:grid-cols-3" activeCount={[filters.role, filters.active].filter(Boolean).length}>
          <Input placeholder="Search name, email or CID" value={filters.q} onChange={(e) => setF({ q: e.target.value })} />
          <Select value={filters.role} onChange={(e) => setF({ role: e.target.value })} placeholder="All roles" options={(roles || []).map((r) => ({ value: r.code, label: ROLE_LABELS[r.code] || r.name }))} />
          <Select value={filters.active} onChange={(e) => setF({ active: e.target.value })} placeholder="Any status" options={[{ value: 'true', label: 'Active' }, { value: 'false', label: 'Inactive' }]} />
        </FilterBar>
        <ErrorBox error={error} />
        {loading && !data ? <Spinner /> : <Table columns={columns} rows={data?.rows || []} />}
        <Pager page={page} pageSize={25} total={data?.total || 0} onPage={setPage} />
      </Card>
      <CreateUser open={creating} onClose={() => setCreating(false)} roles={roles || []} onSaved={reload} />
      <EditUser user={editing} onClose={() => setEditing(null)} roles={roles || []} onSaved={reload} />
      <Modal open={!!confirm} title="Please confirm" onClose={() => setConfirm(null)} size="sm"
        footer={<><Button variant="secondary" onClick={() => setConfirm(null)}>Cancel</Button><Button variant={confirm?.type === 'delete' ? 'danger' : 'primary'} loading={busy} onClick={() => doConfirm().catch(() => setConfirm(null))}>Confirm</Button></>}>
        <p className="text-sm text-slate-700">{confirmText}</p>
      </Modal>
    </div>
  );
}
