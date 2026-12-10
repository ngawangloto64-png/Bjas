import { Link } from 'react-router-dom';
import { CalendarDays, Megaphone, Upload, Search as SearchIcon } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { JournalCalendar, ImportantLinks } from '../../components/PortalSidebar';
import { useApi } from '../../lib/hooks';
import { publicImage } from '../../lib/api';
import { fmtDate, humanize } from '../../lib/format';
import { Badge, Card, Empty, ErrorBox, Spinner } from '../../components/ui';
import { ArticleCard } from './Article';

export function AnnouncementItem({ a }) {
  const tone = { CALL_FOR_PAPERS: 'green', CALL_FOR_ABSTRACTS: 'purple', CALL_FOR_PROPOSALS: 'amber' }[a.type] || 'blue';
  return (
    <div className="border-b border-slate-100 pb-3 last:border-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-2"><Badge tone={tone}>{humanize(a.type)}</Badge><span className="text-xs text-slate-400">{fmtDate(a.publishFrom)}</span></div>
      <p className="mt-1 font-medium text-slate-800">{a.title}</p>
      <p className="mt-0.5 line-clamp-4 whitespace-pre-line text-sm text-slate-600">{a.body}</p>
      {a.type === 'CALL_FOR_ABSTRACTS' && a.eventId && <Link to={`/app/abstracts/new?eventId=${a.eventId}`} className="mt-1 inline-block text-sm font-medium text-brand-600 hover:underline">Submit an abstract →</Link>}
      {a.type === 'CALL_FOR_PAPERS' && <Link to="/submit" className="mt-1 inline-block text-sm font-medium text-brand-600 hover:underline">Upload manuscript →</Link>}
    </div>
  );
}

export default function Home() {
  const { data, error, loading } = useApi('/public/home');
  const [q, setQ] = useState('');
  const nav = useNavigate();
  if (loading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  const issue = data.currentIssue;
  const win = data.submissionWindow;
  return (
    <div className="space-y-8">
      <section className="overflow-hidden rounded-xl bg-gradient-to-br from-brand-700 to-brand-900 text-white shadow">
        <div className="grid gap-6 p-6 sm:p-10 md:grid-cols-[1fr_auto] md:items-center">
          <div>
            <h1 className="text-2xl font-bold sm:text-3xl">Advancing livestock science for Bhutan</h1>
            <p className="mt-2 max-w-2xl text-brand-100">The Bhutan Journal of Animal Science publishes peer-reviewed research on livestock production, animal health, nutrition, breeding, dairy, poultry, fisheries and related fields.</p>
            <form onSubmit={(e) => { e.preventDefault(); nav(`/search?q=${encodeURIComponent(q)}`); }} className="mt-5 flex max-w-xl gap-2">
              <label htmlFor="home-q" className="sr-only">Search articles</label>
              <input id="home-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by title, author, keyword or ID" className="flex-1 rounded-md border-0 bg-white px-3 py-2 placeholder:text-slate-400 text-sm text-slate-800 focus:ring-2 focus:ring-saffron-400" />
              <button className="inline-flex items-center gap-1 rounded-md bg-white/15 px-4 py-2 text-sm font-medium hover:bg-white/25"><SearchIcon className="h-4 w-4" />Search</button>
            </form>
          </div>
          <div className="flex flex-col gap-2">
            <Link to="/submit" className="inline-flex items-center justify-center gap-2 rounded-md bg-saffron-500 px-5 py-3 font-semibold text-white shadow hover:bg-saffron-400"><Upload className="h-5 w-5" />Upload Manuscript</Link>
            <Link to="/track" className="text-center text-sm text-brand-100 hover:underline">Track a submission</Link>
          </div>
        </div>
        {win && (
          <div className="border-t border-white/10 bg-black/10 px-6 py-2.5 text-sm text-brand-100 sm:px-10">
            <CalendarDays className="mr-1 inline h-4 w-4" />
            Submission timeline for this issue: <strong className="text-white">{fmtDate(win.from)} – {fmtDate(win.to)}</strong>. {win.note}
          </div>
        )}
      </section>

      <div className="grid gap-8 lg:grid-cols-[1fr_20rem]">
        <section>
          <div className="mb-4 flex items-end justify-between">
            <h2 className="text-xl font-semibold text-brand-900">Current Issue</h2>
            <Link to="/archive" className="text-sm text-brand-600 hover:underline">View archive →</Link>
          </div>
          {issue ? (
            <>
              <div className="mb-5 flex flex-col gap-4 glass rounded-2xl p-4 sm:flex-row">
                {issue.coverImage && <img src={publicImage(issue.coverImage)} alt={`Cover of ${issue.title}`} className="h-48 w-36 shrink-0 rounded object-cover shadow" />}
                <div>
                  <p className="text-sm font-medium text-saffron-500">Vol {issue.volume}, Issue {issue.issue} · {issue.year}</p>
                  <Link to={`/issues/${issue.id}`} className="text-lg font-semibold text-brand-900 hover:underline">{issue.title}</Link>
                  <p className="mt-1 whitespace-pre-line text-sm text-slate-600">{issue.description}</p>
                  <p className="mt-2 text-xs text-slate-500">Published {fmtDate(issue.publishedAt)} · {issue.articles.length} article(s)</p>
                </div>
              </div>
              <div className="space-y-3">{issue.articles.map((a) => <ArticleCard key={a.id} a={a} />)}</div>
              {!issue.articles.length && <Empty title="No articles in this issue yet" />}
            </>
          ) : <Empty title="No issue has been published yet" />}
        </section>

        <aside className="space-y-6">
          <Card title={<span className="inline-flex items-center gap-2"><CalendarDays className="h-4 w-4" />Open calls</span>}>
            {data.openCalls.length ? (
              <ul className="space-y-3 text-sm">
                {data.openCalls.map((c) => (
                  <li key={c.id}>
                    <p className="font-medium text-slate-800">{c.title}</p>
                    <p className="text-xs text-slate-500">{c.venue} · {fmtDate(c.eventFrom)}</p>
                    <p className="text-xs text-slate-500">Submissions {c.isOpen ? 'close' : 'open'} {fmtDate(c.isOpen ? c.closeDate : c.openDate)}</p>
                    {c.isOpen && <Link to={`/app/abstracts/new?eventId=${c.id}`} className="text-xs font-medium text-brand-600 hover:underline">Submit abstract →</Link>}
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-slate-400">No open calls at the moment.</p>}
          </Card>
          <Card title={<span className="inline-flex items-center gap-2"><Megaphone className="h-4 w-4" />Announcements</span>} actions={<Link to="/announcements" className="text-xs text-brand-600 hover:underline">All</Link>}>
            {data.announcements.length ? <div className="space-y-3">{data.announcements.slice(0, 5).map((a) => <AnnouncementItem key={a.id} a={a} />)}</div> : <p className="text-sm text-slate-400">No announcements.</p>}
          </Card>
          <Card title="About the journal">
            <ul className="space-y-1.5 text-sm">
              {data.pages.map((p) => <li key={p.slug}><Link to={`/page/${p.slug}`} className="text-brand-700 hover:underline">{p.title}</Link></li>)}
              <li><Link to="/statistics" className="text-brand-700 hover:underline">Journal statistics</Link></li>
            </ul>
          </Card>
          <JournalCalendar />
          <ImportantLinks />
        </aside>
      </div>
    </div>
  );
}
