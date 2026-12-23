import { useEffect, useState } from 'react';
import { ExternalLink, Pencil, Plus, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api';
import { useApi } from '../../lib/hooks';
import { fmtDate, fmtDateTime, humanize } from '../../lib/format';
import EditorialMembers from './EditorialMembers';
import { Badge, Button, Card, Checkbox, ErrorBox, Grid, Input, Modal, Notice, PageHeader, Select, Spinner, Table, Tabs, Textarea, cx, useAction } from '../../components/ui';

const ANN_TYPES = ['GENERAL', 'CALL_FOR_PAPERS', 'CALL_FOR_ABSTRACTS', 'CALL_FOR_PROPOSALS'];
const toInput = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');

function PagesTab() {
  const { data, loading, error, reload } = useApi('/cms/pages');
  const [slug, setSlug] = useState(null);
  const [form, setForm] = useState(null);
  const [creating, setCreating] = useState(false);
  const [run, busy] = useAction();
  const page = data?.find((p) => p.slug === slug) || data?.[0];
  useEffect(() => { if (page && !creating) setForm({ slug: page.slug, title: page.title, content: page.content, sortOrder: page.sortOrder, published: page.published }); }, [page?.slug, data, creating]); // eslint-disable-line react-hooks/exhaustive-deps
  if (loading && !data) return <Spinner />;
  const save = () => {
    const s = form.slug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-');
    if (!s || !form.title) return null;
    return run(() => api.put(`/cms/pages/${s}`, form), 'Page saved').then(() => { setCreating(false); setSlug(s); reload(); });
  };
  return (
    <div className="grid gap-4 lg:grid-cols-[16rem_1fr]">
      <Card title="Pages" actions={<Button size="sm" variant="secondary" icon={Plus} onClick={() => { setCreating(true); setForm({ slug: '', title: '', content: '', sortOrder: (data?.length || 0), published: true }); }}>New</Button>} bodyClass="p-2">
        <ErrorBox error={error} />
        <ul className="space-y-0.5">
          {(data || []).map((p) => (
            <li key={p.slug}>
              <button type="button" onClick={() => { setCreating(false); setSlug(p.slug); }} className={cx('w-full rounded-md px-3 py-2 text-left text-sm', !creating && page?.slug === p.slug ? 'bg-brand-50 text-brand-700' : 'hover:bg-white/70')}>
                <span className="flex items-center justify-between gap-2">{p.title}{!p.published && <Badge>Hidden</Badge>}</span>
                <span className="block font-mono text-[11px] text-slate-400">/page/{p.slug}</span>
              </button>
            </li>
          ))}
        </ul>
      </Card>
      {form && (
        <Card title={creating ? 'New page' : form.title}
          actions={<>
            {!creating && <Link to={`/page/${form.slug}`} target="_blank" className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs text-brand-600 hover:bg-brand-50"><ExternalLink className="h-3.5 w-3.5" />View</Link>}
            <Button size="sm" loading={busy} onClick={save} disabled={!form.title || !form.slug}>Save</Button>
          </>}>
          <div className="space-y-4">
            <Grid cols={3}>
              <Input label="Slug" required disabled={!creating} value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} hint="URL: /page/<slug>" />
              <Input label="Title" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
              <Input label="Menu order" type="number" value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: Number(e.target.value) })} />
            </Grid>
            <Textarea label="Content" rows={16} value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} hint="Plain text; line breaks are preserved on the portal." />
            <Checkbox label="Published (visible on the public portal)" checked={form.published} onChange={(e) => setForm({ ...form, published: e.target.checked })} />
            {['aim-and-scope', 'submissions', 'editorial-team', 'forward', 'contact'].includes(form.slug) && <Notice>This page is linked from the portal's main navigation/footer.</Notice>}
          </div>
        </Card>
      )}
    </div>
  );
}

function AnnouncementsTab() {
  const { data, loading, error, reload } = useApi('/cms/announcements');
  const [edit, setEdit] = useState(null);
  const [del, setDel] = useState(null);
  const [run, busy] = useAction();
  if (loading && !data) return <Spinner />;
  const save = () => {
    const body = { ...edit, publishTo: edit.publishTo || null };
    const call = edit.id ? api.put(`/cms/announcements/${edit.id}`, body) : api.post('/cms/announcements', body);
    return run(() => call, 'Announcement saved').then(() => { setEdit(null); reload(); });
  };
  const remove = () => run(() => api.del(`/cms/announcements/${del.id}`), 'Announcement deleted').then(() => { setDel(null); reload(); });
  const now = new Date();
  const columns = [
    { key: 'title', label: 'Title', render: (a) => <div><p className="font-medium">{a.title}</p><p className="line-clamp-1 max-w-md text-xs text-slate-500">{a.body}</p></div> },
    { key: 'type', label: 'Type', render: (a) => <Badge tone={a.type === 'GENERAL' ? 'gray' : 'purple'}>{humanize(a.type)}</Badge> },
    { key: 'window', label: 'Shown', render: (a) => <span className="whitespace-nowrap text-xs">{fmtDate(a.publishFrom)} – {a.publishTo ? fmtDate(a.publishTo) : 'no end'}</span> },
    { key: 'status', label: 'Status', render: (a) => (!a.published ? <Badge>Hidden</Badge> : new Date(a.publishFrom) > now ? <Badge tone="blue">Scheduled</Badge> : a.publishTo && new Date(a.publishTo) < now ? <Badge>Expired</Badge> : <Badge tone="green">Live</Badge>) },
    { key: 'createdAt', label: 'Created', render: (a) => <span className="text-xs">{fmtDateTime(a.createdAt)}</span> },
    { key: 'a', label: '', className: 'text-right whitespace-nowrap', render: (a) => <div className="flex justify-end gap-1"><Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEdit({ ...a, publishFrom: toInput(a.publishFrom), publishTo: toInput(a.publishTo) })} title="Edit" /><Button size="sm" variant="ghost" icon={Trash2} onClick={() => setDel(a)} title="Delete" /></div> },
  ];
  return (
    <div className="space-y-4">
      <ErrorBox error={error} />
      <div className="flex justify-end"><Button icon={Plus} onClick={() => setEdit({ type: 'GENERAL', title: '', body: '', publishFrom: toInput(new Date()), publishTo: '', published: true })}>New announcement</Button></div>
      <Table columns={columns} rows={data || []} empty="No announcements" />
      <Modal open={!!edit} title={edit?.id ? 'Edit announcement' : 'New announcement'} onClose={() => setEdit(null)}
        footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Cancel</Button><Button loading={busy} disabled={!edit?.title || !edit?.body} onClick={save}>Save</Button></>}>
        {edit && (
          <div className="space-y-3">
            <Select label="Type" required placeholder={false} value={edit.type} onChange={(e) => setEdit({ ...edit, type: e.target.value })} options={ANN_TYPES.map((t) => ({ value: t, label: humanize(t) }))} />
            <Input label="Title" required value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} />
            <Textarea label="Body" required rows={6} value={edit.body} onChange={(e) => setEdit({ ...edit, body: e.target.value })} />
            <Grid cols={2}>
              <Input label="Publish from" type="date" value={edit.publishFrom} onChange={(e) => setEdit({ ...edit, publishFrom: e.target.value })} />
              <Input label="Publish until" type="date" value={edit.publishTo || ''} onChange={(e) => setEdit({ ...edit, publishTo: e.target.value })} hint="Optional" />
            </Grid>
            <Checkbox label="Published" checked={edit.published} onChange={(e) => setEdit({ ...edit, published: e.target.checked })} />
          </div>
        )}
      </Modal>
      <Modal open={!!del} title="Delete announcement" onClose={() => setDel(null)} size="sm" footer={<><Button variant="secondary" onClick={() => setDel(null)}>Cancel</Button><Button variant="danger" loading={busy} onClick={remove}>Delete</Button></>}>
        <p className="text-sm">Delete "{del?.title}"? It will be removed from the public portal.</p>
      </Modal>
    </div>
  );
}

export default function Cms() {
  const [tab, setTab] = useState(() => new URLSearchParams(window.location.search).get('tab') || 'pages');
  return (
    <div>
      <PageHeader title="Website content" subtitle="Manage the public portal pages, announcements and editorial team" />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'pages', label: 'Pages' }, { value: 'announcements', label: 'Announcements' }, { value: 'team', label: 'Editorial team' }]} />
      {tab === 'pages' ? <PagesTab /> : tab === 'team' ? <EditorialMembers /> : <AnnouncementsTab />}
    </div>
  );
}
