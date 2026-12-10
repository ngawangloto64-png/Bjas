import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search as SearchIcon, X } from 'lucide-react';
import { useApi, useMaster } from '../../lib/hooks';
import { Button, Empty, ErrorBox, Grid, Input, PageHeader, Pager, Select, Spinner } from '../../components/ui';
import { ArticleCard } from './Article';

const KEYS = ['q', 'author', 'title', 'keyword', 'code', 'from', 'to', 'year', 'month', 'categoryId', 'sectionId', 'volumeId'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export default function Search() {
  const [sp, setSp] = useSearchParams();
  const params = Object.fromEntries(KEYS.map((k) => [k, sp.get(k) || '']));
  const page = Number(sp.get('page') || 1);
  const [form, setForm] = useState(params);
  const [advanced, setAdvanced] = useState(KEYS.slice(1).some((k) => params[k]));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setForm(params), [sp.toString()]);
  const { data, error, loading } = useApi('/public/search', { ...params, page, pageSize: 10 });
  const categories = useMaster('CATEGORY');
  const sections = useMaster('SECTION');
  const { data: volumes } = useApi('/public/archive');
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const apply = (e) => {
    e?.preventDefault();
    const next = new URLSearchParams(Object.entries(form).filter(([, v]) => v));
    setSp(next);
  };
  const year = new Date().getFullYear();
  return (
    <div>
      <PageHeader title="Search articles" subtitle="Search published BJAS articles by author, title, Manuscript ID, keyword or abstract" />
      <form onSubmit={apply} className="mb-6 space-y-4 glass rounded-2xl p-4">
        <div className="flex gap-2">
          <div className="flex-1"><Input aria-label="Search" placeholder="Title, abstract, keyword, author or Manuscript/Article ID" value={form.q} onChange={set('q')} /></div>
          <Button type="submit" icon={SearchIcon}>Search</Button>
        </div>
        <button type="button" className="text-sm text-brand-600 hover:underline" onClick={() => setAdvanced((a) => !a)}>{advanced ? 'Hide' : 'Show'} advanced filters</button>
        {advanced && (
          <Grid cols={4}>
            <Input label="Author name" value={form.author} onChange={set('author')} />
            <Input label="Title" value={form.title} onChange={set('title')} />
            <Input label="Keyword" value={form.keyword} onChange={set('keyword')} />
            <Input label="Manuscript / Article ID" value={form.code} onChange={set('code')} />
            <Input label="Published from" type="date" value={form.from} onChange={set('from')} />
            <Input label="Published to" type="date" value={form.to} onChange={set('to')} />
            <Select label="Year" value={form.year} onChange={set('year')} options={Array.from({ length: year - 2015 }, (_, i) => ({ value: year - i, label: String(year - i) }))} placeholder="Any year" />
            <Select label="Month" value={form.month} onChange={set('month')} disabled={!form.year} options={MONTHS.map((m, i) => ({ value: i + 1, label: m }))} placeholder="Any month" />
            <Select label="Category" value={form.categoryId} onChange={set('categoryId')} options={categories.map((c) => ({ value: c.id, label: c.label }))} placeholder="All categories" />
            <Select label="Section" value={form.sectionId} onChange={set('sectionId')} options={sections.map((c) => ({ value: c.id, label: c.label }))} placeholder="All sections" />
            <Select label="Volume / Issue" value={form.volumeId} onChange={set('volumeId')} options={(volumes || []).map((v) => ({ value: v.id, label: `Vol ${v.volume} Issue ${v.issue} (${v.year})` }))} placeholder="All issues" />
            <div className="flex items-end gap-2">
              <Button type="submit">Apply</Button>
              <Button variant="secondary" icon={X} onClick={() => { setForm(Object.fromEntries(KEYS.map((k) => [k, '']))); setSp(new URLSearchParams()); }}>Clear</Button>
            </div>
          </Grid>
        )}
      </form>
      {loading ? <Spinner /> : error ? <ErrorBox error={error} /> : (
        <>
          <p className="mb-3 text-sm text-slate-500">{data.total} article(s) found</p>
          {data.rows.length ? <div className="space-y-3">{data.rows.map((a) => <ArticleCard key={a.id} a={a} showVolume />)}</div> : <Empty title="No articles match your search" />}
          <Pager page={page} pageSize={10} total={data.total} onPage={(p) => { const n = new URLSearchParams(sp); n.set('page', p); setSp(n); }} />
        </>
      )}
    </div>
  );
}
