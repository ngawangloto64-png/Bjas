import { useEffect, useMemo, useState } from 'react';
import { Archive, ArchiveRestore, Pencil, Plus, Power, X } from 'lucide-react';
import { api } from '../../lib/api';
import { clearMasterCache, useApi } from '../../lib/hooks';
import { useAuth } from '../../lib/auth';
import {
  Badge, Button, Card, Checkbox, ErrorBox, Input, Modal, Notice, PageHeader, Select, Spinner, Table, Textarea, cx, useAction,
} from '../../components/ui';

const CHECKLIST_TYPES = ['SUBMISSION_CHECKLIST', 'COPYRIGHT_STATEMENT', 'COI_STATEMENT'];
const SAMPLE = { authors: 'Dorji S, Choden P', year: '2025', title: 'Milk yield of Jersey crossbred cattle', journal: 'Bhutan Journal of Animal Science', volume: '8', issue: '1', pages: '1-12', doi: '10.55555/bjas.2025.001' };

function formatCitation(template, fields) {
  if (!template) return '';
  return template.replace(/\{(\w+)\}/g, (_, k) => fields[k] ?? '').replace(/\s+([,.;:])/g, '$1').replace(/\(\s*\)/g, '').replace(/\s{2,}/g, ' ').trim();
}

function CitationBuilder({ meta, onChange }) {
  const fields = meta?.fields || [];
  const template = meta?.template || '';
  const [newField, setNewField] = useState('');
  const set = (p) => onChange({ ...(meta || {}), fields, template, ...p });
  const addField = () => {
    const k = newField.trim().replace(/[^A-Za-z0-9_]/g, '');
    if (k && !fields.includes(k)) set({ fields: [...fields, k] });
    setNewField('');
  };
  const sample = Object.fromEntries(fields.map((f) => [f, SAMPLE[f] ?? `<${f}>`]));
  return (
    <div className="space-y-3 rounded-lg border border-brand-100 bg-brand-50/40 p-3">
      <p className="text-sm font-semibold text-brand-700">Citation form builder</p>
      <div>
        <p className="mb-1 text-xs font-medium text-slate-600">Fields captured from the publisher</p>
        <div className="flex flex-wrap gap-1.5">
          {fields.map((f) => (
            <span key={f} className="inline-flex items-center gap-1 rounded bg-white px-2 py-1 text-xs ring-1 ring-slate-200">
              <button type="button" className="font-mono text-brand-700" title="Insert into template" onClick={() => set({ template: `${template}{${f}}` })}>{`{${f}}`}</button>
              <X className="h-3 w-3 cursor-pointer text-slate-400 hover:text-red-600" onClick={() => set({ fields: fields.filter((x) => x !== f) })} />
            </span>
          ))}
        </div>
        <div className="mt-2 flex gap-2">
          <Input placeholder="new field key, e.g. publisher" value={newField} onChange={(e) => setNewField(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addField(); } }} />
          <Button variant="secondary" onClick={addField}>Add field</Button>
        </div>
      </div>
      <Textarea label="Template" rows={2} value={template} onChange={(e) => set({ template: e.target.value })} hint="Use {field} placeholders. Click a field above to append it." />
      <div>
        <p className="mb-1 text-xs font-medium text-slate-600">Live preview (sample data)</p>
        <p className="rounded bg-white px-3 py-2 text-sm text-slate-700 ring-1 ring-slate-200">{formatCitation(template, sample) || <span className="text-slate-400">Enter a template</span>}</p>
      </div>
    </div>
  );
}

function ItemModal({ type, item, onClose, onSaved }) {
  const parentType = type.parentType;
  const { data: parents } = useApi(parentType ? `/masters/${parentType.code}/items` : null, { all: 'true' });
  const [form, setForm] = useState(null);
  const [err, setErr] = useState(null);
  const [run, busy] = useAction();
  useEffect(() => {
    setErr(null);
    setForm(item?.id ? { label: item.label, code: item.code, sortOrder: item.sortOrder, parentId: item.parentId || '', meta: item.meta || null }
      : { label: '', code: '', sortOrder: 0, parentId: '', meta: type.code === 'CITATION_STYLE' ? { fields: ['authors', 'year', 'title', 'journal', 'volume', 'issue', 'pages', 'doi'], template: '' } : CHECKLIST_TYPES.includes(type.code) ? { mandatory: true } : null });
  }, [item, type.code]);
  if (!form) return null;
  const save = async () => {
    setErr(null);
    if (!form.label.trim()) return setErr('Label is required');
    if (parentType && !form.parentId) return setErr(`Select the parent ${parentType.name}`);
    const body = { label: form.label, sortOrder: Number(form.sortOrder) || 0, parentId: parentType ? Number(form.parentId) : undefined, meta: form.meta ?? undefined };
    const call = item?.id ? api.put(`/masters/items/${item.id}`, body) : api.post(`/masters/${type.code}/items`, { ...body, code: form.code || undefined });
    await run(() => call, item?.id ? 'Item updated' : 'Item added').then(() => { clearMasterCache(); onSaved(); onClose(); }).catch((e) => setErr(e.message));
  };
  return (
    <Modal open onClose={onClose} title={`${item?.id ? 'Edit' : 'Add'} ${type.name} value`} size={type.code === 'CITATION_STYLE' ? 'lg' : 'md'}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={save}>Save</Button></>}>
      <div className="space-y-4">
        {parentType && (
          <Select label={parentType.name} required value={form.parentId} onChange={(e) => setForm({ ...form, parentId: e.target.value })}
            options={(parents || []).filter((p) => !p.archived).map((p) => ({ value: p.id, label: `${p.label}${p.active ? '' : ' (inactive)'}` }))} />
        )}
        {CHECKLIST_TYPES.includes(type.code)
          ? <Textarea label="Label / statement" required rows={3} value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} />
          : <Input label="Label" required value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} />}
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Code" value={form.code} disabled={!!item?.id} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} hint={item?.id ? 'Codes cannot be changed' : 'Optional – generated from the label'} />
          <Input label="Display order" type="number" value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: e.target.value })} />
        </div>
        {CHECKLIST_TYPES.includes(type.code) && (
          <Checkbox label="Mandatory – authors must tick this before submitting" checked={form.meta?.mandatory !== false} onChange={(e) => setForm({ ...form, meta: { ...(form.meta || {}), mandatory: e.target.checked } })} />
        )}
        {type.code === 'IMPORTANT_LINK' && <Input label="Link URL" required type="url" placeholder="https://" value={form.meta?.url || ''} onChange={(e) => setForm({ ...form, meta: { ...(form.meta || {}), url: e.target.value } })} hint="Shown in the Important links box on the public website" />}
        {type.code === 'CITATION_STYLE' && <CitationBuilder meta={form.meta} onChange={(meta) => setForm({ ...form, meta })} />}
        {err && <Notice tone="red">{err}</Notice>}
      </div>
    </Modal>
  );
}

function TypeModal({ types, onClose, onSaved }) {
  const [form, setForm] = useState({ code: '', name: '', description: '', parentTypeCode: '' });
  const [run, busy] = useAction();
  const save = () => run(() => api.post('/masters/types', form), 'Master created').then((t) => { onSaved(t.code); onClose(); });
  return (
    <Modal open onClose={onClose} title="New master" size="sm" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} disabled={!form.code || !form.name} onClick={save}>Create</Button></>}>
      <div className="space-y-3">
        <Input label="Code" required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '_') })} hint="e.g. SUB_CATEGORY" />
        <Input label="Name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <Textarea label="Description" rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        <Select label="Parent master (hierarchy)" value={form.parentTypeCode} onChange={(e) => setForm({ ...form, parentTypeCode: e.target.value })} placeholder="None" options={types.map((t) => ({ value: t.code, label: t.name }))} hint="Child values can only be created under a valid parent value" />
      </div>
    </Modal>
  );
}

export default function Masters() {
  const { can } = useAuth();
  const { data: types, loading, error, reload: reloadTypes } = useApi('/masters/types');
  const [code, setCode] = useState(null);
  const [q, setQ] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const type = types?.find((t) => t.code === code) || types?.[0];
  const { data: items, loading: itemsLoading, reload } = useApi(type ? `/masters/${type.code}/items` : null, { all: 'true' });
  const [editing, setEditing] = useState(null);
  const [newType, setNewType] = useState(false);
  const [run] = useAction();
  const canEdit = can('masters:update') || can('masters:create');

  const filtered = useMemo(() => (items || []).filter((i) => (showArchived || !i.archived) && (!q || i.label.toLowerCase().includes(q.toLowerCase()) || i.code.toLowerCase().includes(q.toLowerCase()))), [items, q, showArchived]);
  const patch = (i, body, msg) => run(() => api.put(`/masters/items/${i.id}`, body), msg).then(() => { clearMasterCache(); reload(); });

  const columns = [
    { key: 'label', label: 'Label', render: (i) => <div className={cx(i.archived && 'text-slate-400 line-through')}><p className="max-w-lg">{i.label}</p>{type?.code === 'CITATION_STYLE' && i.meta?.template && <p className="font-mono text-xs text-slate-400">{i.meta.template}</p>}</div> },
    { key: 'code', label: 'Code', render: (i) => <span className="font-mono text-xs">{i.code}</span> },
    type?.parentType && { key: 'parent', label: type.parentType.name, render: (i) => i.parent?.label || '—' },
    type?.code === 'IMPORTANT_LINK' && { key: 'url', label: 'URL', render: (i) => (i.meta?.url ? <a href={i.meta.url} target="_blank" rel="noreferrer" className="text-brand-600 hover:underline">{i.meta.url}</a> : <span className="text-red-600">Missing URL</span>) },
    CHECKLIST_TYPES.includes(type?.code) && { key: 'mandatory', label: 'Mandatory', render: (i) => (i.meta?.mandatory === false ? 'No' : 'Yes') },
    { key: 'sortOrder', label: 'Order' },
    { key: 'status', label: 'Status', render: (i) => (i.archived ? <Badge>Archived</Badge> : <Badge tone={i.active ? 'green' : 'amber'}>{i.active ? 'Active' : 'Inactive'}</Badge>) },
    canEdit && {
      key: 'actions', label: '', className: 'text-right whitespace-nowrap', render: (i) => (
        <div className="flex justify-end gap-1">
          <Button size="sm" variant="ghost" icon={Pencil} title="Edit" onClick={() => setEditing(i)} />
          {!i.archived && <Button size="sm" variant="ghost" icon={Power} title={i.active ? 'Deactivate' : 'Activate'} onClick={() => patch(i, { active: !i.active }, i.active ? 'Deactivated' : 'Activated')} />}
          <Button size="sm" variant="ghost" icon={i.archived ? ArchiveRestore : Archive} title={i.archived ? 'Restore' : 'Archive'} onClick={() => patch(i, { archived: !i.archived, ...(i.archived ? { active: true } : {}) }, i.archived ? 'Restored' : 'Archived')} />
        </div>
      ),
    },
  ].filter(Boolean);

  if (loading && !types) return <Spinner />;
  return (
    <div>
      <PageHeader title="Master management" subtitle="Every drop-down in the system is driven by these masters. Changes take effect immediately – no code change or redeployment." actions={canEdit && <Button variant="secondary" icon={Plus} onClick={() => setNewType(true)}>New master</Button>} />
      <ErrorBox error={error} />
      <div className="grid gap-4 lg:grid-cols-[17rem_1fr]">
        <Card title="Masters" bodyClass="p-2">
          <ul className="max-h-[70vh] space-y-0.5 overflow-y-auto">
            {(types || []).map((t) => (
              <li key={t.code}>
                <button type="button" onClick={() => { setCode(t.code); setQ(''); }} className={cx('w-full rounded-md px-3 py-2 text-left text-sm', type?.code === t.code ? 'bg-brand-50 text-brand-700' : 'hover:bg-white/70')}>
                  <span className="flex items-center justify-between gap-2"><span>{t.name}</span><span className="text-xs text-slate-400">{t._count.items}</span></span>
                  {t.parentType && <span className="block text-[11px] text-slate-400">child of {t.parentType.name}</span>}
                </button>
              </li>
            ))}
          </ul>
        </Card>
        {type && (
          <Card title={<span>{type.name} <span className="ml-1 font-mono text-xs font-normal text-slate-400">{type.code}</span></span>}
            actions={canEdit && <Button size="sm" icon={Plus} onClick={() => setEditing({})}>Add value</Button>}>
            {type.description && <p className="mb-3 text-sm text-slate-500">{type.description}</p>}
            {type.parentType && <Notice>Hierarchical master: every value must belong to a {type.parentType.name}. Deactivating a parent also deactivates its children.</Notice>}
            <div className="my-3 flex flex-wrap items-center gap-3">
              <div className="w-full max-w-xs"><Input placeholder="Search values" value={q} onChange={(e) => setQ(e.target.value)} /></div>
              <Checkbox label="Show archived" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
            </div>
            {itemsLoading && !items ? <Spinner /> : <Table columns={columns} rows={filtered} empty="No values yet" />}
          </Card>
        )}
      </div>
      {editing && type && <ItemModal type={type} item={editing} onClose={() => setEditing(null)} onSaved={() => { reload(); reloadTypes(); }} />}
      {newType && <TypeModal types={types || []} onClose={() => setNewType(false)} onSaved={(c) => { reloadTypes(); setCode(c); }} />}
    </div>
  );
}
