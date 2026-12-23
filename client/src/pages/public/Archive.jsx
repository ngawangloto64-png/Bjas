// Archive – "3D bookshelf": every published issue is a book standing on a glass shelf (one shelf per
// year), spine facing out. Hover / keyboard focus pulls the book off the shelf and turns it to show
// its cover. A year timeline rail jumps between shelves. CoverBook is reused by the Issue page.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, Library, Star } from 'lucide-react';
import { useApi } from '../../lib/hooks';
import CoverImage from '../../components/CoverImage';
import BookLink, { isReadable } from '../../components/BookLink';
import { useSite } from '../../lib/site';
import { publicImage } from '../../lib/api';
import { fmtDate } from '../../lib/format';
import { Empty, ErrorBox, Spinner, cx } from '../../components/ui';

// distinct cover/spine colours per volume (deterministic)
const PALETTES = [
  ['#2e75b6', '#10283f', '#f5b041'],
  ['#3a9d6a', '#0f3324', '#ffe08a'],
  ['#8064a2', '#241838', '#f6c1ff'],
  ['#c0504d', '#3a1210', '#ffd6a5'],
  ['#e8912d', '#4a2606', '#fff1c9'],
  ['#4bacc6', '#0b2c36', '#d6f6ff'],
  ['#6d5dfc', '#1b1550', '#c7d2fe'],
];
export const paletteFor = (v) => {
  const key = `${v.volume}-${v.issue}`;
  let h = 0;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTES[h % PALETTES.length];
};

/* ── the book object (cover, spine, page edges, back) ────────────────────── */
function BookFaces({ v, W, H, D }) {
  const [main, dark, accent] = paletteFor(v);
  const cover = v.coverImage ? publicImage(v.coverImage) : null;
  return (
    <>
      {/* front cover */}
      <div className="absolute inset-0 overflow-hidden rounded-r-lg rounded-l-[3px] ring-1 ring-white/25" style={{ transform: `translateZ(${D / 2}px)`, backfaceVisibility: 'hidden' }}>
        {cover ? <CoverImage src={cover} ratio={W / H} /> : (
          <div className="relative flex h-full w-full flex-col justify-between p-3 text-white" style={{ background: `linear-gradient(155deg, ${main} 0%, ${dark} 100%)` }}>
            <div className="pointer-events-none absolute inset-0 opacity-50" style={{ background: `radial-gradient(circle at 85% 12%, ${accent}66, transparent 45%)` }} />
            <svg viewBox="0 0 200 60" className="pointer-events-none absolute bottom-10 left-0 w-full opacity-25" aria-hidden="true"><path d="M0 60 L30 25 L50 40 L80 8 L110 38 L135 20 L165 45 L200 18 L200 60 Z" fill="white" /></svg>
            <div className="relative">
              <p className="text-[7px] font-semibold uppercase tracking-[0.25em]" style={{ color: accent }}>Bhutan Journal of</p>
              <p className="mt-0.5 text-[15px] font-bold leading-tight">Animal<br />Science</p>
              <div className="mt-2 h-0.5 w-7 rounded" style={{ background: accent }} />
            </div>
            <div className="relative text-[9px] leading-tight">
              <p className="font-semibold">Vol {v.volume} · Issue {v.issue}</p>
              <p className="opacity-70">{v.year}</p>
            </div>
          </div>
        )}
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(115deg,rgba(255,255,255,0.3)_0%,transparent_35%,transparent_70%,rgba(255,255,255,0.08)_100%)]" />
      </div>
      {/* spine */}
      <div className="absolute left-0 top-0 flex flex-col items-center justify-between overflow-hidden rounded-l-[3px] py-3 text-white"
        style={{ width: D, height: H, transform: `rotateY(-90deg) translateZ(${D / 2}px)`, background: `linear-gradient(90deg, ${dark}, ${main} 55%, ${dark})` }}>
        <span className="h-0.5 w-5 rounded" style={{ background: accent }} />
        <span className="text-[11px] font-semibold uppercase tracking-[0.2em]" style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}>Vol {v.volume} · No {v.issue}</span>
        <span className="text-[10px] font-bold" style={{ color: accent }}>{String(v.year).slice(2)}</span>
      </div>
      {/* page block (fore-edge) */}
      <div className="absolute right-0 top-[3px] rounded-sm bg-[repeating-linear-gradient(90deg,#f8f5ee_0px,#f8f5ee_2px,#ddd5c4_3px)]"
        style={{ width: D - 4, height: H - 6, transform: `rotateY(90deg) translateZ(${(D - 4) / 2 - 1}px)` }} />
      {/* top edge */}
      <div className="absolute left-0 top-0 rounded-sm bg-[repeating-linear-gradient(0deg,#f8f5ee_0px,#f8f5ee_2px,#ddd5c4_3px)]"
        style={{ width: W - 4, height: D - 4, transform: `rotateX(90deg) translateZ(${D / 2 - 2}px)` }} />
      {/* back cover */}
      <div className="absolute inset-0 rounded-l-lg rounded-r-[3px]" style={{ transform: `rotateY(180deg) translateZ(${D / 2}px)`, background: dark }} />
    </>
  );
}

/* Book on the shelf: spine out; hover/focus pulls it out and turns it to the cover. */
function ShelfBook({ v }) {
  const W = 150, H = 212, D = 46;
  return (
    <Link
      to={`/issues/${v.id}`}
      aria-label={`Volume ${v.volume}, Issue ${v.issue} (${v.year}) – ${v._count.articles} article${v._count.articles === 1 ? '' : 's'}${v.isCurrent ? ' – current issue' : ''}`}
      className="group/book relative shrink-0 rounded-md outline-none transition-[width] duration-500 ease-[cubic-bezier(0.34,1.4,0.64,1)] [perspective:1000px] focus-visible:ring-2 focus-visible:ring-saffron-400 motion-reduce:transition-none"
      style={{ height: H, '--w': `${W + 16}px` }}
    >
      <span className="block h-full w-[46px] transition-[width] duration-500 ease-[cubic-bezier(0.34,1.4,0.64,1)] group-hover/book:w-[var(--w)] group-focus-visible/book:w-[var(--w)] motion-reduce:transition-none" />
      <span
        className="absolute left-1/2 top-0 block [transform-style:preserve-3d] transition-transform duration-500 ease-[cubic-bezier(0.34,1.4,0.64,1)] [transform:translateX(-50%)_translateZ(-75px)_rotateY(90deg)] group-hover/book:[transform:translateX(-50%)_translateY(-14px)_translateZ(10px)_rotateY(-16deg)] group-focus-visible/book:[transform:translateX(-50%)_translateY(-14px)_translateZ(10px)_rotateY(-16deg)] motion-reduce:transition-none"
        style={{ width: W, height: H }}
      >
        <BookFaces v={v} W={W} H={H} D={D} />
      </span>
      {v.isCurrent && (
        <span className="absolute -top-2 left-1/2 z-10 flex h-5 w-5 -translate-x-1/2 items-center justify-center rounded-full bg-saffron-400 text-white shadow-md ring-2 ring-white/80 transition-opacity group-hover/book:opacity-0" title="Current issue">
          <Star className="h-3 w-3 fill-current" />
        </span>
      )}
    </Link>
  );
}

/* Book shown cover-first at an angle (Issue page header). Reacts to hover with a gentle turn. */
export function CoverBook({ v, W = 190, H = 268, D = 40 }) {
  const book = (
    <div className="group/cb [perspective:1200px]" style={{ width: W + 20, height: H + 10 }}>
      <div className="relative mx-auto [transform-style:preserve-3d] [transform:rotateY(-24deg)_rotateX(6deg)] transition-transform duration-700 ease-out group-hover/cb:[transform:rotateY(-8deg)_rotateX(2deg)_translateZ(16px)] motion-reduce:transition-none"
        style={{ width: W, height: H }}>
        <BookFaces v={v} W={W} H={H} D={D} />
      </div>
      <div className="mx-auto -mt-2 h-4 w-3/4 rounded-[50%] bg-black/30 blur-md" aria-hidden="true" />
    </div>
  );
  return isReadable(v)
    ? <BookLink v={v} label={`Volume ${v.volume}, Issue ${v.issue}`} className="block rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-saffron-400">{book}</BookLink>
    : book;
}

/* Glass shelf board with depth */
function Shelf({ children }) {
  return (
    <div className="relative">
      <div className="flex items-end gap-2 overflow-x-auto px-4 pb-0 pt-8 [scrollbar-width:thin] sm:gap-3 sm:px-6">
        {children}
      </div>
      {/* board: top surface + front edge */}
      <div className="relative mx-1 h-4 rounded-t-sm bg-gradient-to-b from-white/80 to-white/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-slate-900/5 [transform:perspective(600px)_rotateX(55deg)] [transform-origin:top] dark:from-white/15 dark:to-white/5" />
      <div className="mx-1 -mt-1 h-3 rounded-b-lg bg-gradient-to-b from-slate-300/80 to-slate-400/50 shadow-[0_14px_30px_-10px_rgba(15,23,42,0.45)] dark:from-slate-300/60 dark:to-slate-300/30" />
    </div>
  );
}

export default function Archive() {
  const { journalName } = useSite();
  const { data, error, loading } = useApi('/public/archive');
  const [active, setActive] = useState(null);
  const groups = useMemo(() => {
    const byYear = (data || []).reduce((acc, v) => { (acc[v.year] ||= []).push(v); return acc; }, {});
    return Object.keys(byYear).sort((a, b) => b - a).map((y) => ({ year: y, vols: byYear[y] }));
  }, [data]);

  // highlight the year whose shelf is in view
  useEffect(() => {
    if (!groups.length || typeof IntersectionObserver === 'undefined') return undefined;
    const obs = new IntersectionObserver((entries) => {
      const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (vis) setActive(vis.target.dataset.year);
    }, { rootMargin: '-30% 0px -55% 0px' });
    groups.forEach((g) => { const el = document.getElementById(`year-${g.year}`); if (el) obs.observe(el); });
    return () => obs.disconnect();
  }, [groups]);

  if (loading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  const totalArticles = (data || []).reduce((s, v) => s + v._count.articles, 0);
  const jump = (y) => {
    const el = document.getElementById(`year-${y}`);
    if (el) el.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    setActive(String(y));
  };

  return (
    <div className="space-y-8">
      {/* header */}
      <header className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-[#10283f] via-[#1f4e79] to-[#2e75b6] p-6 text-white shadow-[0_30px_70px_-35px_rgba(16,40,63,0.9)] ring-1 ring-white/10 sm:p-8" data-keep-light>
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_80%_at_100%_0%,rgba(245,176,65,0.35),transparent_60%),radial-gradient(50%_70%_at_0%_100%,rgba(109,93,252,0.35),transparent_60%)]" />
        <div className="relative flex flex-wrap items-end justify-between gap-6">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.25em] text-[#f5b041]"><Library className="h-4 w-4" /> The archive</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Every issue, on the shelf</h1>
            <p className="mt-2 max-w-xl text-sm text-white/75">All published volumes of the {journalName}. Hover or tab to a book to take it off the shelf; select it to open the issue.</p>
          </div>
          <dl className="flex gap-3">
            {[[data.length, 'issues'], [totalArticles, 'articles'], [groups.length, groups.length === 1 ? 'year' : 'years']].map(([n, l]) => (
              <div key={l} className="rounded-2xl border border-white/15 bg-white/10 px-4 py-3 text-center backdrop-blur">
                <dt className="sr-only">{l}</dt>
                <dd className="text-2xl font-bold">{n}</dd>
                <dd className="text-[11px] uppercase tracking-wide text-white/70">{l}</dd>
              </div>
            ))}
          </dl>
        </div>
      </header>

      {!groups.length ? <Empty title="No published issues yet" /> : (
        <div className="grid gap-6 lg:grid-cols-[6.5rem_minmax(0,1fr)]">
          {/* year rail: vertical on desktop, horizontal chips on small screens */}
          <nav aria-label="Jump to year" className="lg:sticky lg:top-40 lg:self-start">
            <ol className="flex gap-2 overflow-x-auto pb-1 lg:relative lg:flex-col lg:gap-1 lg:overflow-visible lg:border-l lg:border-slate-300/70 lg:pb-0 lg:pl-4">
              {groups.map((g) => {
                const on = (active ?? groups[0].year) === g.year;
                return (
                  <li key={g.year} className="relative shrink-0">
                    <span aria-hidden="true" className={cx('absolute -left-[21px] top-1/2 hidden h-2.5 w-2.5 -translate-y-1/2 rounded-full ring-4 transition lg:block', on ? 'bg-saffron-500 ring-saffron-400/30' : 'bg-slate-300 ring-transparent')} />
                    <button type="button" onClick={() => jump(g.year)} aria-current={on ? 'true' : undefined}
                      className={cx('rounded-full px-3 py-1.5 text-sm font-semibold transition lg:rounded-xl lg:px-2 lg:text-left', on ? 'bg-white/80 text-slate-900 shadow-sm ring-1 ring-slate-900/5' : 'text-slate-500 hover:text-slate-800')}>
                      {g.year}
                      <span className="ml-1.5 text-[11px] font-normal text-slate-400">{g.vols.length}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </nav>

          <div className="min-w-0 space-y-10">
            {groups.map((g) => (
              <section key={g.year} id={`year-${g.year}`} data-year={g.year} aria-labelledby={`yh-${g.year}`} className="scroll-mt-40">
                <div className="mb-1 flex items-baseline gap-3">
                  <h2 id={`yh-${g.year}`} className="bg-gradient-to-r from-slate-900 to-slate-500 bg-clip-text text-4xl font-black tracking-tight text-transparent">{g.year}</h2>
                  <span className="text-sm text-slate-500">{g.vols.length} issue{g.vols.length === 1 ? '' : 's'} · {g.vols.reduce((s, v) => s + v._count.articles, 0)} articles</span>
                </div>
                <div className="glass rounded-[28px] px-2 pb-5 pt-2 sm:px-4">
                  <Shelf>{g.vols.map((v) => <ShelfBook key={v.id} v={v} />)}</Shelf>
                  {/* shelf labels: readable list (also the touch-friendly way in) */}
                  <ul className="mt-5 grid gap-2 px-2 sm:grid-cols-2">
                    {g.vols.map((v) => {
                      const [main] = paletteFor(v);
                      return (
                        <li key={v.id}>
                          <Link to={`/issues/${v.id}`} className="flex items-center gap-3 rounded-2xl bg-white/60 px-3 py-2.5 ring-1 ring-slate-900/5 transition hover:-translate-y-0.5 hover:bg-white/80">
                            <span className="h-9 w-1.5 shrink-0 rounded-full" style={{ background: main }} />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-semibold text-slate-800">{v.title}</span>
                              <span className="block text-xs text-slate-500">Vol {v.volume} · Issue {v.issue} · {fmtDate(v.publishedAt)}</span>
                            </span>
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-900/5 px-2 py-0.5 text-xs font-medium text-slate-600"><BookOpen className="h-3 w-3" />{v._count.articles}</span>
                            {v.isCurrent && <span className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">Current</span>}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </section>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
