// Issue page: glass header with the issue as a 3D book (shared with the Archive shelf),
// then the articles grouped by section.
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, BookOpen, BookOpenText, CalendarDays, ExternalLink, Star } from 'lucide-react';
import { isReadable } from '../../components/BookLink';
import { useApi } from '../../lib/hooks';
import { fmtDate } from '../../lib/format';
import { Empty, ErrorBox, Spinner } from '../../components/ui';
import { ArticleCard } from './Article';
import { CoverBook, paletteFor } from './Archive';

export default function Issue() {
  const { id } = useParams();
  const { data: v, error, loading } = useApi(`/public/volumes/${id}`, null, [id]);
  if (loading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  const sections = v.articles.reduce((acc, a) => { (acc[a.section || 'Articles'] ||= []).push(a); return acc; }, {});
  const [main, dark] = paletteFor(v);
  return (
    <div className="space-y-8">
      <Link to="/archive" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-brand-600"><ArrowLeft className="h-4 w-4" /> Back to the archive</Link>

      <header className="glass relative overflow-hidden rounded-[30px] p-6 sm:p-8">
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full opacity-30 blur-3xl" style={{ background: main }} aria-hidden="true" />
        <div className="pointer-events-none absolute -bottom-24 left-10 h-56 w-56 rounded-full opacity-20 blur-3xl" style={{ background: dark }} aria-hidden="true" />
        <div className="relative flex flex-col items-center gap-8 sm:flex-row sm:items-center">
          <div className="shrink-0"><CoverBook v={v} /></div>
          <div className="min-w-0 text-center sm:text-left">
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-saffron-500">Volume {v.volume} · Issue {v.issue} · {v.year}</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">{v.title}</h1>
            {v.description && <p className="mt-3 max-w-2xl whitespace-pre-line text-slate-600">{v.description}</p>}
            <div className="mt-5 flex flex-wrap justify-center gap-2 sm:justify-start">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/60 px-3 py-1.5 text-xs font-medium text-slate-700 ring-1 ring-slate-900/5"><BookOpen className="h-3.5 w-3.5" />{v.articles.length} article{v.articles.length === 1 ? '' : 's'}</span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/60 px-3 py-1.5 text-xs font-medium text-slate-700 ring-1 ring-slate-900/5"><CalendarDays className="h-3.5 w-3.5" />Published {fmtDate(v.publishedAt)}</span>
              {v.isCurrent && <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-700"><Star className="h-3.5 w-3.5" />Current issue</span>}
            </div>
            {isReadable(v) && (
              <a href={v.readUrl} target="_blank" rel="noopener noreferrer"
                className="mt-5 inline-flex items-center gap-2 rounded-2xl bg-gradient-to-b from-[#f7b24f] to-[#e8912d] px-5 py-2.5 text-sm font-semibold text-white shadow-[0_5px_0_#a85f12,0_12px_24px_-8px_rgba(232,145,45,0.8)] transition-all hover:-translate-y-0.5 active:translate-y-[5px] active:shadow-none">
                <BookOpenText className="h-4 w-4" /> Read the full issue <ExternalLink className="h-3.5 w-3.5 opacity-80" />
              </a>
            )}
          </div>
        </div>
      </header>

      {!v.articles.length && <Empty title="No articles in this issue" />}
      <div className="space-y-8">
        {Object.entries(sections).map(([s, list]) => (
          <section key={s} aria-labelledby={`sec-${s}`}>
            <div className="mb-3 flex items-center gap-3">
              <h2 id={`sec-${s}`} className="text-sm font-semibold uppercase tracking-[0.18em] text-brand-700">{s}</h2>
              <span className="h-px flex-1 bg-gradient-to-r from-slate-300/80 to-transparent" />
              <span className="text-xs text-slate-400">{list.length}</span>
            </div>
            <div className="space-y-3">{list.map((a) => <ArticleCard key={a.id} a={a} />)}</div>
          </section>
        ))}
      </div>
    </div>
  );
}
