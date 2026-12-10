import { useState } from 'react';
import { Pencil, Plus, Send } from 'lucide-react';
import { api, publicImage } from '../../lib/api';
import { useApi } from '../../lib/hooks';
import { fmtDate } from '../../lib/format';
import { Badge, Button, ErrorBox, FilePicker, Grid, Input, Modal, PageHeader, Spinner, Textarea, useAction } from '../../components/ui';

const EMPTY = { volume: '', issue: '', year: new Date().getFullYear(), title: '', description: '', urlPath: '' };

export default function Volumes() {
  const { data, error, loading, reload } = useApi('/publishing/volumes');
  const [form, setForm] = useState(null);
  const [cover, setCover] = useState(null);
  const [run, busy] = useAction();
  const open = (v) => { setCover(null); setForm(v ? { ...v } : { ...EMPTY }); };
  const save = async () => {
    const f = new FormData();
    ['volume', 'issue', 'year', 'title', 'description', 'urlPath'].forEach((k) => f.append(k, form[k] ?? ''));
    if (cover) f.append('coverImage', cover);
    await run(() => (form.id ? api.uploadPut(`/publishing/volumes/${form.id}`, f) : api.upload('/publishing/volumes', f)), form.id ? 'Volume updated' : 'Volume created');
    setForm(null); reload();
  };
  const publish = (v) => window.confirm(`Publish Vol ${v.volume} Issue ${v.issue} as the current issue? The present current issue moves to the archive.`) && run(() => api.post(`/publishing/volumes/${v.id}/publish`), 'Issue published as current').then(reload).catch(() => {});
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  return (
    <div>
      <PageHeader back="/app/publish" title="Volumes & issues" subtitle="Create issues, link articles and publish the current issue" actions={<Button icon={Plus} onClick={() => open(null)}>Create volume</Button>} />
      <ErrorBox error={error} />
      {loading && !data ? <Spinner /> : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {(data || []).map((v) => (
            <div key={v.id} className="flex gap-3 glass rounded-2xl p-3 shadow-sm">
              {v.coverImage ? <img src={publicImage(v.coverImage)} alt="" className="h-32 w-24 shrink-0 rounded object-cover" /> : <div className="flex h-32 w-24 shrink-0 items-center justify-center rounded bg-brand-50 text-xs text-brand-700">No cover</div>}
              <div className="min-w-0 flex-1">
                <p className="font-semibold">Vol {v.volume}, Issue {v.issue} ({v.year})</p>
                <p className="truncate text-sm text-slate-600">{v.title}</p>
                <div className="mt-1 flex flex-wrap gap-1">{v.isCurrent ? <Badge tone="green">Current</Badge> : v.isPublished ? <Badge>Archived</Badge> : <Badge tone="amber">Unpublished</Badge>}<Badge tone="blue">{v._count?.articles ?? 0} article(s)</Badge></div>
                {v.publishedAt && <p className="mt-1 text-xs text-slate-400">Published {fmtDate(v.publishedAt)}</p>}
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" icon={Pencil} onClick={() => open(v)}>Edit</Button>
                  {!v.isCurrent && <Button size="sm" variant="success" icon={Send} loading={busy} onClick={() => publish(v)}>Publish as current</Button>}
                </div>
              </div>
            </div>
          ))}
          {!data?.length && <p className="text-sm text-slate-400">No volumes yet</p>}
        </div>
      )}
      <Modal open={!!form} title={form?.id ? 'Edit volume' : 'Create volume'} onClose={() => setForm(null)} footer={<><Button variant="secondary" onClick={() => setForm(null)}>Cancel</Button><Button loading={busy} onClick={() => save().catch(() => {})}>Save</Button></>}>
        {form && (
          <div className="space-y-4">
            <Grid cols={3}>
              <Input label="Volume" required value={form.volume} onChange={set('volume')} />
              <Input label="Issue" required value={form.issue} onChange={set('issue')} />
              <Input label="Year" required type="number" value={form.year} onChange={set('year')} />
            </Grid>
            <Input label="Title" required value={form.title} onChange={set('title')} />
            <Textarea label="Description" required value={form.description} onChange={set('description')} />
            <Input label="URL path" value={form.urlPath || ''} onChange={set('urlPath')} hint="Optional friendly URL, e.g. vol-9-issue-1" />
            <FilePicker label="Cover image" required={!form.id} accept=".png,.jpg,.jpeg,.webp" hint={cover ? `Selected: ${cover.name}` : form.coverImage ? 'Leave empty to keep the current cover' : undefined} onFiles={(fs) => setCover(fs[0])} />
          </div>
        )}
      </Modal>
    </div>
  );
}
