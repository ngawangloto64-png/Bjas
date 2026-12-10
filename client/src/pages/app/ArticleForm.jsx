import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Plus, Trash2, Wand2 } from 'lucide-react';
import { api } from '../../lib/api';
import { useApi, useMaster } from '../../lib/hooks';
import {
  Badge, Button, Card, Checkbox, ErrorBox, FilePicker, Grid, Input, MultiSelect, Notice, PageHeader, Section, Select, Spinner, TagInput, Textarea, useAction,
} from '../../components/ui';

const FIELD_LABELS = { authors: 'Author(s)', year: 'Year', title: 'Title', journal: 'Journal', volume: 'Volume', issue: 'Issue', pages: 'Pages', doi: 'DOI' };
const blankAuthor = () => ({ name: '', affiliation: '', orcid: '', isCorresponding: false, inBrowseList: true });

function CitationRow({ row, styles, onChange, onRemove, index }) {
  const [run, busy] = useAction();
  const style = styles.find((s) => s.id === Number(row.styleId));
  const fields = style?.meta?.fields || ['text'];
  const preview = async () => {
    const r = await run(() => api.post('/publishing/citations/preview', { styleId: row.styleId, fields: row.fields || {} }));
    onChange({ ...row, formatted: r.formatted, suggestion: r.suggestion, citedArticleId: r.suggestion?.id || null });
  };
  return (
    <div className="space-y-3 rounded-lg border border-slate-200 p-3">
      <div className="flex items-end gap-2">
        <Select label={`Citation ${index + 1} – style`} className="flex-1" value={row.styleId || ''} onChange={(e) => onChange({ ...row, styleId: Number(e.target.value) || '', formatted: '', suggestion: null })} options={styles} />
        <Button variant="ghost" icon={Trash2} onClick={onRemove} aria-label="Remove citation">Remove</Button>
      </div>
      {row.styleId ? (
        <>
          <Grid cols={4}>
            {fields.map((f) => (
              <Input key={f} label={FIELD_LABELS[f] || f} className={f === 'title' || f === 'authors' ? 'sm:col-span-2' : ''} value={row.fields?.[f] || ''} onChange={(e) => onChange({ ...row, fields: { ...(row.fields || {}), [f]: e.target.value }, formatted: '' })} />
            ))}
          </Grid>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="secondary" icon={Wand2} loading={busy} onClick={() => preview().catch(() => {})}>Format & check BJAS</Button>
            {row.formatted && <p className="flex-1 rounded bg-slate-50 px-2 py-1 text-sm">{row.formatted}</p>}
          </div>
        </>
      ) : (
        <Textarea label="Citation text" rows={2} value={row.formatted || ''} onChange={(e) => onChange({ ...row, formatted: e.target.value, rawText: e.target.value })} hint="Or select a style to use the configured citation form." />
      )}
      {(row.suggestion || row.citedArticleId) && (
        <div className="flex flex-wrap items-center gap-2 rounded-md bg-emerald-50 px-3 py-2 text-sm">
          <Badge tone="green">BJAS article</Badge>
          <span className="flex-1">{row.suggestion ? `${row.suggestion.articleCode} – ${row.suggestion.title}` : `Linked to BJAS article #${row.citedArticleId}`}</span>
          <Checkbox label="Confirm as BJAS citation (adds to “Cited by”)" checked={!!row.citedArticleId} onChange={(e) => onChange({ ...row, citedArticleId: e.target.checked ? row.suggestion?.id || row.citedArticleId : null })} />
        </div>
      )}
    </div>
  );
}

export default function ArticleForm() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const manuscriptId = sp.get('manuscriptId');
  const sections = useMaster('SECTION');
  const categories = useMaster('CATEGORY');
  const styles = useMaster('CITATION_STYLE');
  const vols = useApi('/publishing/volumes');
  const [form, setForm] = useState(null);
  const [pdf, setPdf] = useState(null);
  const [cover, setCover] = useState(null);
  const [loadErr, setLoadErr] = useState(null);
  const [run, busy] = useAction();

  useEffect(() => {
    (async () => {
      try {
        if (id) {
          const a = await api.get(`/publishing/articles/${id}`);
          setForm({ ...a, publishedAt: a.publishedAt?.slice(0, 10), authors: a.authors?.length ? a.authors : [blankAuthor()], citations: a.citations.map((c) => ({ styleId: c.styleId || '', fields: c.fields || {}, formatted: c.formatted, rawText: c.rawText, citedArticleId: c.citedArticleId })) });
        } else {
          const base = { volumeId: '', articleCode: '', title: '', sectionId: '', categoryIds: [], keywords: [], abstract: '', doi: '', pages: '', publishedAt: new Date().toISOString().slice(0, 10), authors: [blankAuthor()], citations: [] };
          if (manuscriptId) {
            const m = (await api.get('/publishing/ready')).find((x) => x.id === Number(manuscriptId));
            if (!m) throw new Error('Manuscript is not ready to publish');
            const authors = [{ name: m.authorInfo?.name, affiliation: m.authorInfo?.agency || m.authorInfo?.affiliation, orcid: m.authorInfo?.orcid, isCorresponding: true, inBrowseList: true },
              ...m.contributors.filter((c) => c.email !== m.authorInfo?.email).map((c) => ({ name: c.name, affiliation: c.affiliation, orcid: c.orcid, isCorresponding: c.isCorresponding, inBrowseList: c.inBrowseList }))];
            Object.assign(base, { manuscriptId: m.id, manuscriptCode: m.code, title: m.title, sectionId: m.sectionId || '', categoryIds: m.categoryIds, keywords: m.keywords, abstract: m.abstract || '', authors });
          }
          setForm(base);
        }
      } catch (e) { setLoadErr(e); }
    })();
  }, [id, manuscriptId]);

  if (loadErr) return <ErrorBox error={loadErr} />;
  if (!form) return <Spinner />;
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const setAuthor = (i, patch) => set({ authors: form.authors.map((a, j) => (j === i ? { ...a, ...patch } : a)) });

  const save = async () => {
    const payload = { ...form, authors: form.authors.filter((a) => a.name?.trim()), citations: form.citations.filter((c) => c.formatted || c.rawText).map(({ suggestion: _s, ...c }) => c) };
    if (!payload.volumeId) throw new Error('Select a volume');
    const f = new FormData();
    f.append('data', JSON.stringify(payload));
    if (pdf) f.append('manuscript', pdf);
    if (cover) f.append('coverImage', cover);
    await (id ? api.uploadPut(`/publishing/articles/${id}`, f) : api.upload('/publishing/articles', f));
  };
  const onSave = () => run(save, id ? 'Article updated' : 'Article published – all users have been notified').then(() => nav('/app/publish/articles')).catch(() => {});

  return (
    <div className="space-y-5">
      <PageHeader back={id ? '/app/publish/articles' : '/app/publish'} title={id ? `Edit article ${form.articleCode}` : 'Publish article'} subtitle={form.manuscriptCode ? `Linked to manuscript ${form.manuscriptCode}` : !id ? 'Not linked to a manuscript (legacy / migrated article)' : undefined} />
      <Card title="Article details">
        <div className="space-y-4">
          <Grid cols={3}>
            <Select label="Volume / issue" required value={form.volumeId || ''} onChange={(e) => set({ volumeId: Number(e.target.value) || '' })} options={(vols.data || []).map((v) => ({ value: v.id, label: `Vol ${v.volume} Issue ${v.issue} (${v.year})${v.isCurrent ? ' – current' : ''}` }))} />
            <Input label="Article ID" required value={form.articleCode} disabled={!!id} onChange={(e) => set({ articleCode: e.target.value })} />
            <Input label="DOI" value={form.doi || ''} onChange={(e) => set({ doi: e.target.value })} hint="Optional" />
          </Grid>
          <Input label="Title" required value={form.title} onChange={(e) => set({ title: e.target.value })} />
          <Grid cols={2}>
            <Select label="Section" value={form.sectionId || ''} onChange={(e) => set({ sectionId: Number(e.target.value) || '' })} options={sections} />
            <MultiSelect label="Category" options={categories} value={form.categoryIds || []} onChange={(v) => set({ categoryIds: v })} />
          </Grid>
          <TagInput label="Keywords" value={form.keywords || []} onChange={(v) => set({ keywords: v })} />
          <Textarea label="Abstract" rows={6} value={form.abstract || ''} onChange={(e) => set({ abstract: e.target.value })} />
          <Grid cols={2}>
            <Input label="Page(s)" required value={form.pages} onChange={(e) => set({ pages: e.target.value })} placeholder="e.g. 1-12" />
            <Input label="Date published" required type="date" value={form.publishedAt || ''} onChange={(e) => set({ publishedAt: e.target.value })} />
          </Grid>
        </div>
      </Card>
      <Card title="Authors & co-authors" actions={<Button size="sm" variant="secondary" icon={Plus} onClick={() => set({ authors: [...form.authors, blankAuthor()] })}>Add co-author</Button>}>
        <div className="space-y-3">
          {form.authors.map((a, i) => (
            <div key={i} className="grid gap-2 rounded-md border border-slate-200 p-3 sm:grid-cols-12">
              <Input className="sm:col-span-4" placeholder="Name" value={a.name || ''} onChange={(e) => setAuthor(i, { name: e.target.value })} />
              <Input className="sm:col-span-4" placeholder="Affiliation" value={a.affiliation || ''} onChange={(e) => setAuthor(i, { affiliation: e.target.value })} />
              <Input className="sm:col-span-3" placeholder="ORCID" value={a.orcid || ''} onChange={(e) => setAuthor(i, { orcid: e.target.value })} />
              <button type="button" className="text-slate-400 hover:text-red-600 sm:col-span-1" onClick={() => set({ authors: form.authors.filter((_, j) => j !== i) })} aria-label="Remove author"><Trash2 className="mx-auto h-4 w-4" /></button>
              <div className="flex gap-4 sm:col-span-12">
                <Checkbox label="Corresponding author" checked={!!a.isCorresponding} onChange={(e) => setAuthor(i, { isCorresponding: e.target.checked })} />
                <Checkbox label="Show in browse list" checked={a.inBrowseList !== false} onChange={(e) => setAuthor(i, { inBrowseList: e.target.checked })} />
              </div>
            </div>
          ))}
        </div>
      </Card>
      <Card title="Files">
        <Grid cols={2}>
          <FilePicker label="Article (PDF only)" required={!id} accept=".pdf" hint={pdf ? `Selected: ${pdf.name}` : id ? 'Leave empty to keep the current PDF' : undefined} onFiles={(fs) => setPdf(fs[0])} />
          <FilePicker label="Cover image" accept=".png,.jpg,.jpeg,.webp" hint={cover ? `Selected: ${cover.name}` : 'Optional'} onFiles={(fs) => setCover(fs[0])} />
        </Grid>
      </Card>
      <Card title="Citations (references)" actions={<Button size="sm" variant="secondary" icon={Plus} onClick={() => set({ citations: [...form.citations, { styleId: styles[0]?.id || '', fields: {}, formatted: '' }] })}>Add citation</Button>}>
        <Section title="" description="Citations are formatted using the style templates configured in Masters. Citations matching an article already published in BJAS are suggested – confirm them to add this article to that article's “Cited by” list.">
          <div className="space-y-3">
            {form.citations.map((c, i) => (
              <CitationRow key={i} index={i} row={c} styles={styles} onChange={(r) => set({ citations: form.citations.map((x, j) => (j === i ? r : x)) })} onRemove={() => set({ citations: form.citations.filter((_, j) => j !== i) })} />
            ))}
            {!form.citations.length && <p className="text-sm text-slate-400">No citations added</p>}
          </div>
        </Section>
      </Card>
      {!id && <Notice>Publishing makes the article visible on the public portal immediately and notifies all registered users.</Notice>}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={() => nav(-1)}>Cancel</Button>
        <Button variant="success" loading={busy} onClick={onSave}>{id ? 'Save changes' : 'Publish article'}</Button>
      </div>
    </div>
  );
}
