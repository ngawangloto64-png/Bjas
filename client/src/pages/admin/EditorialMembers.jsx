// Website content → Editorial team: add, edit, reorder, hide and remove the people listed on the
// public "Editorial Team" page. Members don't need a login account.
import { useState } from 'react';
import { ArrowDown, ArrowUp, ExternalLink, EyeOff, ImagePlus, Pencil, Plus, Trash2, UserPlus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api, publicImage } from '../../lib/api';
import { useApi } from '../../lib/hooks';
import { Badge, Button, Card, Checkbox, Empty, ErrorBox, FilePicker, Grid, Input, Modal, Notice, Select, Spinner, Textarea, useAction, useToast } from '../../components/ui';

const CATEGORIES = [
  { value: 'EDITOR_IN_CHIEF', label: 'Editor-in-Chief' },
  { value: 'EDITORIAL_BOARD', label: 'Editorial Board' },
  { value: 'ADVISORY_BOARD', label: 'Advisory Board' },
];
const BLANK = { name: '', category: 'EDITORIAL_BOARD', position: '', designation: '', affiliation: '', country: 'Bhutan', email: '', bio: '', image: '', active: true };

function Photo({ m, size = 'h-10 w-10' }) {
  return m.image
    ? <img src={publicImage(m.image)} alt="" className={`${size} shrink-0 rounded-full object-cover ring-2 ring-white`} />
    : <span className={`${size} flex shrink-0 items-center justify-center rounded-full bg-brand-100 text-xs font-semibold text-brand-700`}>{m.name.split(/\s+/).filter((w) => !/^(dr|prof|dasho)\.?$/i.test(w)).slice(0, 2).map((w) => w[0]).join('').toUpperCase()}</span>;
}

export default function EditorialMembers() {
  const { data, loading, error, reload } = useApi('/cms/editorial-members');
  const [edit, setEdit] = useState(null);
  const [del, setDel] = useState(null);
  const [run, busy] = useAction();
  const toast = useToast();
  if (loading && !data) return <Spinner />;
  const members = data || [];

  const save = () => {
    const body = { ...edit, sortOrder: edit.id ? edit.sortOrder : members.filter((m) => m.category === edit.category).length };
    const call = edit.id ? api.put(`/cms/editorial-members/${edit.id}`, body) : api.post('/cms/editorial-members', body);
    return run(() => call, edit.id ? 'Member updated' : 'Member added').then(() => { setEdit(null); reload(); });
  };
  const remove = () => run(() => api.del(`/cms/editorial-members/${del.id}`), 'Member removed').then(() => { setDel(null); reload(); });
  const importUsers = () => run(() => api.post('/cms/editorial-members/import')).then((r) => {
    toast(r.imported ? `${r.imported} member${r.imported > 1 ? 's' : ''} imported` : 'Everyone with an editorial role is already listed');
    reload();
  });
  const move = (list, i, dir) => {
    const order = list.map((m) => m.id);
    [order[i], order[i + dir]] = [order[i + dir], order[i]];
    return run(() => api.put('/cms/editorial-members-order', { order })).then(reload);
  };
  const uploadPhoto = (files) => {
    const f = files[0];
    if (!f) return;
    const fd = new FormData();
    fd.append('image', f);
    run(() => api.upload('/cms/images', fd), 'Photo uploaded').then((r) => setEdit((e) => ({ ...e, image: r.url.split('/').pop() })));
  };

  return (
    <div className="space-y-4">
      <ErrorBox error={error} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link to="/editorial-team" target="_blank" className="inline-flex items-center gap-1 text-sm text-brand-600 hover:underline"><ExternalLink className="h-4 w-4" />View public page</Link>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" icon={UserPlus} loading={busy && !edit} onClick={importUsers} title="Add users who hold the Editor-in-Chief or Editorial Board role">Import from user roles</Button>
          <Button icon={Plus} onClick={() => setEdit({ ...BLANK })}>Add member</Button>
        </div>
      </div>
      {!members.length && <Notice>No members have been added here yet, so the public page currently lists the users who hold the Editor-in-Chief or Editorial Board role. Once you add or import members, only this list is shown.</Notice>}
      <p className="text-xs text-slate-500">The introduction text above the team is edited in the <strong>Pages</strong> tab → Editorial Team.</p>

      {CATEGORIES.map((c) => {
        const list = members.filter((m) => m.category === c.value);
        return (
          <Card key={c.value} title={`${c.label} (${list.length})`} actions={<Button size="sm" variant="secondary" icon={Plus} onClick={() => setEdit({ ...BLANK, category: c.value })}>Add</Button>} bodyClass="p-2">
            {list.length ? (
              <ul className="divide-y divide-slate-200/60">
                {list.map((m, i) => (
                  <li key={m.id} className="flex items-center gap-3 px-3 py-2.5">
                    <Photo m={m} />
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 font-medium text-slate-800">{m.name}{m.position && <Badge tone="blue">{m.position}</Badge>}{!m.active && <Badge><EyeOff className="mr-1 inline h-3 w-3" />Hidden</Badge>}</p>
                      <p className="truncate text-xs text-slate-500">{[m.designation, m.affiliation, m.country].filter(Boolean).join(' · ') || '—'}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <Button size="sm" variant="ghost" icon={ArrowUp} disabled={i === 0 || busy} onClick={() => move(list, i, -1)} aria-label={`Move ${m.name} up`} />
                      <Button size="sm" variant="ghost" icon={ArrowDown} disabled={i === list.length - 1 || busy} onClick={() => move(list, i, 1)} aria-label={`Move ${m.name} down`} />
                      <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEdit({ ...BLANK, ...Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v ?? ''])) })} aria-label={`Edit ${m.name}`} />
                      <Button size="sm" variant="ghost" icon={Trash2} onClick={() => setDel(m)} aria-label={`Remove ${m.name}`} />
                    </div>
                  </li>
                ))}
              </ul>
            ) : <Empty title={`No ${c.label.toLowerCase()} members`} />}
          </Card>
        );
      })}

      <Modal open={!!edit} size="lg" title={edit?.id ? `Edit ${edit.name}` : 'Add editorial team member'} onClose={() => setEdit(null)}
        footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Cancel</Button><Button loading={busy} disabled={!edit?.name?.trim()} onClick={save}>Save</Button></>}>
        {edit && (
          <div className="space-y-4">
            <Grid cols={2}>
              <Input label="Full name" required value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="e.g. Dr. Karma Wangchuk" />
              <Select label="Group" required placeholder={false} value={edit.category} onChange={(e) => setEdit({ ...edit, category: e.target.value })} options={CATEGORIES} />
              <Input label="Title on the page" hint="Optional, e.g. Managing Editor, Associate Editor" value={edit.position} onChange={(e) => setEdit({ ...edit, position: e.target.value })} />
              <Input label="Designation" value={edit.designation} onChange={(e) => setEdit({ ...edit, designation: e.target.value })} placeholder="e.g. Principal Livestock Officer" />
              <Input label="Affiliation / organisation" value={edit.affiliation} onChange={(e) => setEdit({ ...edit, affiliation: e.target.value })} />
              <Input label="Country" value={edit.country} onChange={(e) => setEdit({ ...edit, country: e.target.value })} />
              <Input label="Email" type="email" hint="For internal use – not shown publicly" value={edit.email} onChange={(e) => setEdit({ ...edit, email: e.target.value })} />
            </Grid>
            <Textarea label="Short bio" rows={3} hint="Optional – shown on the card" value={edit.bio} onChange={(e) => setEdit({ ...edit, bio: e.target.value })} />
            <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-start">
              <FilePicker label="Photo" accept=".png,.jpg,.jpeg,.webp" hint="Square photo works best" onFiles={uploadPhoto} disabled={busy} />
              <div className="flex flex-col items-center gap-2 sm:pt-6">
                {edit.image ? <img src={publicImage(edit.image)} alt="Photo preview" className="h-20 w-20 rounded-full object-cover ring-2 ring-white" /> : <span className="flex h-20 w-20 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-400"><ImagePlus className="h-6 w-6" /></span>}
                {edit.image && <Button size="sm" variant="ghost" icon={Trash2} onClick={() => setEdit({ ...edit, image: '' })}>Remove</Button>}
              </div>
            </div>
            <Checkbox label="Show on the public Editorial Team page" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} />
          </div>
        )}
      </Modal>
      <Modal open={!!del} title="Remove member" onClose={() => setDel(null)} size="sm" footer={<><Button variant="secondary" onClick={() => setDel(null)}>Cancel</Button><Button variant="danger" loading={busy} onClick={remove}>Remove</Button></>}>
        <p className="text-sm">Remove <strong>{del?.name}</strong> from the editorial team? To keep them but take them off the page, edit and untick “Show on the public page” instead. Their user account (if any) is not affected.</p>
      </Modal>
    </div>
  );
}
