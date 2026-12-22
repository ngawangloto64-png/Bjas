// Search – "spotlight": a large glass command bar (press "/" to focus), quick category / year
// chips, a collapsible glass panel with every advanced filter, removable active-filter chips and
// result cards with the matched words highlighted. All filters stay in the URL (shareable).
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Download, Eye, Quote, Search as SearchIcon, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { useApi, useMaster } from '../../lib/hooks';
import { fmtDate } from '../../lib/format';
import { Button, ErrorBox, Grid, Input, Pager, Select, Spinner, cx } from '../../components/ui';
import { AuthorsLine } from './Article';

const KEYS = ['q', 'author', 'title', 'keyword', 'code', 'from', 'to', 'year', 'month', 'categoryId', 'sectionId', 'volumeId'];
const ADVANCED = ['author', 'title', 'keyword', 'code', 'from', 'to', 'month', 'sectionId', 'volumeId'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const LABELS = { q: 'Text', author: 'Author', title: 'Title', keyword: 'Keyword', code: 'ID', from: 'From', to: 'To', year: 'Year', month: 'Month', categoryId: 'Category', sectionId: 'Section', volumeId: 'Issue' };
const SUGGESTIONS = ['dairy', 'yak', 'poultry', 'parasites', 'feed', 'milk yield'];

// ── highlighting ────────────────────────────────────────────────────────────
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function Highlight({ text, terms }) {
  if (!text) return null;
  if (!terms.length) return text;
  const re = new RegExp(`(${terms.map(escapeRe).join('|')})`, 'gi');
  return String(text).split(re).map((part, i) => (i % 2
    ? <mark key={i} className="rounded-[4px] bg-saffron-400/35 px-0.5 text-inherit dark:bg-saffron-400/30">{part}</mark>
    : part));
}
// a short abstract excerpt centred on the first match
function snippet(text, terms, len = 220) {
  if (!text) return '';
  const t = String(text);
  if (!terms.length) return t.length > len ? `${t.slice(0, len)}…` : t;
  const idx = t.toLowerCase().search(new RegExp(terms.map(escapeRe).join('|'), 'i'));
  if (idx < 0) return t.length > len ? `${t.slice(0, len)}…` : t;
  const start = Math.max(0, idx - 70);
  const out = t.slice(start, start + len);
  return `${start > 0 ? '…' : ''}${out}${start + len < t.length ? '…' : ''}`;
}

function ResultCard({ a, terms }) {
  return (
    <article className="glass group relative overflow-hidden rounded-3xl p-5 transition hover:-translate-y-0.5">
      <span aria-hidden="true" className="absolute inset-y-4 left-0 w-1 rounded-r-full bg-gradient-to-b from-saffron-400 to-[#6d5dfc] opacity-0 transition group-hover:opacity-100" />
      <div className="mb-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
        {a.section && <span className="rounded-full bg-brand-50 px-2 py-0.5 font-semibold text-brand-700 ring-1 ring-brand-200">{a.section}</span>}
        {a.categories?.map((c) => <span key={c} className="rounded-full bg-slate-900/5 px-2 py-0.5 font-medium text-slate-600"><Highlight text={c} terms={terms} /></span>)}
        {a.volume && <Link to={`/issues/${a.volume.id}`} className="relative z-10 ml-auto font-medium text-slate-500 hover:text-brand-600 hover:underline">Vol {a.volume.volume} · Issue {a.volume.issue} ({a.volume.year})</Link>}
      </div>
      <h3 className="text-lg font-semibold leading-snug text-slate-900">
        <Link to={`/articles/${a.id}`} className="outline-none after:absolute after:inset-0 after:content-[''] focus-visible:underline group-hover:text-brand-600">
          <Highlight text={a.title} terms={terms} />
        </Link>
      </h3>
      <p className="mt-1 text-sm text-slate-600"><Highlight text={(a.authors || []).map((x) => x.name).join(', ')} terms={terms} /></p>
      {a.abstract && <p className="mt-2 text-sm leading-relaxed text-slate-600"><Highlight text={snippet(a.abstract, terms)} terms={terms} /></p>}
      {a.keywords?.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {a.keywords.slice(0, 6).map((k) => <span key={k} className="rounded-md bg-white/60 px-1.5 py-0.5 text-[11px] text-slate-600 ring-1 ring-slate-900/5"><Highlight text={k} terms={terms} /></span>)}
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
        <span className="font-mono">{a.articleCode}</span>
        {a.pages && <span>pp. {a.pages}</span>}
        <span>{fmtDate(a.publishedAt)}</span>
        <span className="inline-flex items-center gap-1"><Eye className="h-3.5 w-3.5" />{a.views}</span>
        <span className="inline-flex items-center gap-1"><Download className="h-3.5 w-3.5" />{a.downloads}</span>
        {a.citedByCount > 0 && <span className="inline-flex items-center gap-1"><Quote className="h-3.5 w-3.5" />Cited by {a.citedByCount}</span>}
        <ArrowRight className="ml-auto h-4 w-4 text-slate-300 transition group-hover:translate-x-1 group-hover:text-brand-600" aria-hidden="true" />
      </div>
    </article>
  );
}

const chip = (on) => cx('shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
  on ? 'bg-[#10283f] text-white shadow-md shadow-[#10283f]/20 dark:bg-[#e3e8f0] dark:text-[#0b0d12]' : 'bg-white/60 text-slate-600 ring-1 ring-slate-900/5 hover:bg-white/80 hover:text-slate-900');

export default function Search() {
  const [sp, setSp] = useSearchParams();
  const params = Object.fromEntries(KEYS.map((k) => [k, sp.get(k) || '']));
  const page = Number(sp.get('page') || 1);
  const [form, setForm] = useState(params);
  const [advanced, setAdvanced] = useState(ADVANCED.some((k) => params[k]));
  const inputRef = useRef(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setForm(params), [sp.toString()]);
  const { data, error, loading } = useApi('/public/search', { ...params, page, pageSize: 10 });
  const categories = useMaster('CATEGORY');
  const sections = useMaster('SECTION');
  const { data: volumes } = useApi('/public/archive');

  // "/" focuses the command bar (unless typing in another field)
  useEffect(() => {
    const onKey = (e) => {
      const t = e.target;
      if (e.key === '/' && !e.metaKey && !e.ctrlKey && !(t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || t?.isContentEditable)) {
        e.preventDefault(); inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const push = (obj) => setSp(new URLSearchParams(Object.entries(obj).filter(([, v]) => v)));
  const apply = (e) => { e?.preventDefault(); push(form); };
  const quick = (k, v) => push({ ...params, [k]: params[k] === String(v) ? '' : String(v), ...(k === 'year' && params.year === String(v) ? { month: '' } : {}) });
  const remove = (k) => push({ ...params, [k]: '', ...(k === 'year' ? { month: '' } : {}) });
  const clearAll = () => { setForm(Object.fromEntries(KEYS.map((k) => [k, '']))); setSp(new URLSearchParams()); };

  const terms = useMemo(() => [params.q, params.author, params.title, params.keyword]
    .flatMap((s) => String(s || '').split(/\s+/)).map((s) => s.trim()).filter((s) => s.length > 1), [params.q, params.author, params.title, params.keyword]);
  const label = (k, v) => {
    if (k === 'categoryId') return categories.find((c) => String(c.id) === v)?.label || v;
    if (k === 'sectionId') return sections.find((c) => String(c.id) === v)?.label || v;
    if (k === 'volumeId') { const x = (volumes || []).find((c) => String(c.id) === v); return x ? `Vol ${x.volume} Issue ${x.issue}` : v; }
    if (k === 'month') return MONTHS[Number(v) - 1] || v;
    return v;
  };
  const active = KEYS.filter((k) => params[k]);
  const advCount = ADVANCED.filter((k) => params[k]).length;
  const year = new Date().getFullYear();
  const recentYears = Array.from({ length: 4 }, (_, i) => year - i);

  return (
    <div className="space-y-6">
      {/* spotlight */}
      <section data-keep-light className="relative isolate overflow-hidden rounded-[30px] bg-[#0b1628] px-5 py-8 text-white shadow-[0_30px_80px_-35px_rgba(16,40,63,0.9)] ring-1 ring-white/10 sm:px-10 sm:py-12">
        <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden="true">
          <div className="absolute left-1/2 top-0 h-[140%] w-[70%] -translate-x-1/2 bg-[conic-gradient(from_180deg_at_50%_0%,transparent_40%,rgba(245,176,65,0.28)_50%,transparent_60%)] blur-2xl" />
          <div className="absolute inset-0 bg-[radial-gradient(50%_60%_at_10%_100%,rgba(109,93,252,0.35),transparent_60%),radial-gradient(40%_50%_at_95%_90%,rgba(46,117,182,0.45),transparent_60%)]" />
        </div>
        <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.25em] text-[#f5b041]"><Sparkles className="h-4 w-4" /> Search the journal</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Find research in seconds</h1>
        <p className="mt-1 max-w-xl text-sm text-white/70">Title, abstract, keyword, author or Manuscript / Article ID – across every published BJAS issue.</p>

        <form onSubmit={apply} role="search" className="mt-6">
          <div className="flex items-center gap-2 rounded-2xl border border-white/15 bg-white/10 p-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.15),0_20px_50px_-20px_rgba(0,0,0,0.6)] backdrop-blur-xl transition focus-within:border-[#f5b041]/70 focus-within:bg-white/15">
            <SearchIcon className="ml-2 h-5 w-5 shrink-0 text-white/60" aria-hidden="true" />
            <label htmlFor="spotlight-q" className="sr-only">Search articles</label>
            <input id="spotlight-q" ref={inputRef} value={form.q} onChange={set('q')} placeholder="e.g. yak parasites, BJAS-MS-2026-0001, Dorji…"
              className="min-w-0 flex-1 bg-transparent px-1 py-2 text-base text-white placeholder:text-white/45 focus:outline-none sm:text-lg" />
            <kbd className="hidden rounded-md border border-white/25 px-1.5 py-0.5 font-mono text-[11px] text-white/60 sm:block" title="Press / to focus">/</kbd>
            <button type="submit" className="rounded-xl bg-white px-4 py-2 text-sm font-semibold text-[#10283f] shadow transition hover:bg-[#fff4df]">Search</button>
          </div>
          {!params.q && (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-white/60">
              <span>Try:</span>
              {SUGGESTIONS.map((s) => (
                <button key={s} type="button" onClick={() => push({ ...params, q: s })} className="rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-white/80 transition hover:bg-white/15">{s}</button>
              ))}
            </div>
          )}
        </form>
      </section>

      {/* quick filters */}
      <div className="glass space-y-3 rounded-3xl p-4">
        <div className="flex items-center gap-2 overflow-x-auto pb-1" role="group" aria-label="Filter by category">
          <span className="shrink-0 text-xs font-semibold uppercase tracking-wide text-slate-500">Category</span>
          <button type="button" className={chip(!params.categoryId)} onClick={() => remove('categoryId')} aria-pressed={!params.categoryId}>All</button>
          {categories.map((c) => (
            <button key={c.id} type="button" className={chip(params.categoryId === String(c.id))} aria-pressed={params.categoryId === String(c.id)} onClick={() => quick('categoryId', c.id)}>{c.label}</button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Year</span>
          <div className="inline-flex rounded-full bg-slate-900/5 p-1" role="group" aria-label="Filter by year">
            <button type="button" className={cx('rounded-full px-3 py-1 text-xs font-medium transition', !params.year ? 'bg-white text-slate-900 shadow-sm dark:bg-white/15' : 'text-slate-500 hover:text-slate-800')} aria-pressed={!params.year} onClick={() => remove('year')}>Any</button>
            {recentYears.map((y) => (
              <button key={y} type="button" className={cx('rounded-full px-3 py-1 text-xs font-medium transition', params.year === String(y) ? 'bg-white text-slate-900 shadow-sm dark:bg-white/15' : 'text-slate-500 hover:text-slate-800')} aria-pressed={params.year === String(y)} onClick={() => quick('year', y)}>{y}</button>
            ))}
          </div>
          <button type="button" onClick={() => setAdvanced((a) => !a)} aria-expanded={advanced} aria-controls="adv-filters"
            className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-white/60 px-3 py-1.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-900/5 transition hover:bg-white/80">
            <SlidersHorizontal className="h-3.5 w-3.5" /> More filters
            {advCount > 0 && <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-saffron-500 px-1 text-[10px] text-white">{advCount}</span>}
          </button>
        </div>

        <div id="adv-filters" className={cx('grid transition-[grid-template-rows] duration-300 motion-reduce:transition-none', advanced ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]')}>
          <div className="overflow-hidden">
            <form onSubmit={apply} className="mt-1 rounded-2xl bg-white/40 p-4 ring-1 ring-slate-900/5" aria-label="Advanced filters" hidden={!advanced}>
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
                  <Button variant="secondary" icon={X} onClick={clearAll}>Clear</Button>
                </div>
              </Grid>
            </form>
          </div>
        </div>
      </div>

      {/* active filter chips */}
      {active.length > 0 && (
        <div className="flex flex-wrap items-center gap-2" aria-label="Active filters">
          {active.map((k) => (
            <span key={k} className="inline-flex items-center gap-1 rounded-full bg-brand-50 py-1 pl-3 pr-1 text-xs text-brand-700 ring-1 ring-brand-200">
              <span className="font-semibold">{LABELS[k]}:</span> {label(k, params[k])}
              <button type="button" onClick={() => remove(k)} className="rounded-full p-0.5 hover:bg-brand-100" aria-label={`Remove ${LABELS[k]} filter`}><X className="h-3 w-3" /></button>
            </span>
          ))}
          <button type="button" onClick={clearAll} className="text-xs font-medium text-slate-500 hover:text-slate-800 hover:underline">Clear all</button>
        </div>
      )}

      {/* results */}
      {loading ? <Spinner /> : error ? <ErrorBox error={error} /> : (
        <section aria-live="polite">
          <p className="mb-3 text-sm text-slate-500">
            <strong className="text-slate-900">{data.total}</strong> article{data.total === 1 ? '' : 's'}
            {params.q ? <> for “<span className="font-medium text-slate-800">{params.q}</span>”</> : active.length ? ' match your filters' : ' published'}
          </p>
          {data.rows.length ? (
            <div className="space-y-4">{data.rows.map((a) => <ResultCard key={a.id} a={a} terms={terms} />)}</div>
          ) : (
            <div className="glass rounded-3xl px-6 py-12 text-center">
              <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-[#10283f] to-[#2e75b6] text-white shadow-lg [transform:rotate(-8deg)]" data-keep-light><SearchIcon className="h-7 w-7" /></div>
              <p className="text-lg font-semibold text-slate-900">No articles match your search</p>
              <p className="mt-1 text-sm text-slate-500">Try fewer words, another spelling, or browse a category:</p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {categories.slice(0, 8).map((c) => <button key={c.id} type="button" className={chip(false)} onClick={() => push({ categoryId: String(c.id) })}>{c.label}</button>)}
              </div>
              {active.length > 0 && <button type="button" onClick={clearAll} className="mt-5 text-sm font-medium text-brand-600 hover:underline">Clear all filters</button>}
            </div>
          )}
          <Pager page={page} pageSize={10} total={data.total} onPage={(p) => { const n = new URLSearchParams(sp); n.set('page', p); setSp(n); }} />
        </section>
      )}
    </div>
  );
}
