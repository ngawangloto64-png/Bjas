// Public home page – immersive glass + 3D design:
//   • night-sky hero with parallax Himalayan ridges, aurora glow and a 3D journal volume
//   • glass stats ribbon with count-up numbers
//   • current-issue articles as 3D tilt cards
//   • side column: open-call "tickets", announcements timeline, about links, calendar, important links
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, BookOpen, CalendarDays, Download, Eye, Globe2, Megaphone, Quote, Search as SearchIcon, ShieldCheck, Sparkles, Upload } from 'lucide-react';
import { JournalCalendar, ImportantLinks } from '../../components/PortalSidebar';
import { useApi } from '../../lib/hooks';
import { publicImage } from '../../lib/api';
import { fmtDate, humanize } from '../../lib/format';
import { Badge, Empty, ErrorBox, Spinner, cx } from '../../components/ui';
import Tilt from '../../components/Tilt';
import { AuthorsLine } from './Article';
import { useSite } from '../../lib/site';
import { useIntroDone } from '../../lib/intro';
import CoverImage from '../../components/CoverImage';

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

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

// ── animated number ─────────────────────────────────────────────────────────
function CountUp({ value, suffix = '' }) {
  const [n, setN] = useState(0);
  const ready = useIntroDone(); // count only once the opening animation has revealed the page
  useEffect(() => {
    if (!ready) return undefined;
    const target = Number(value) || 0;
    if (reducedMotion() || target === 0) { setN(target); return undefined; }
    let raf; const t0 = performance.now(); const dur = 1200;
    const tick = (t) => { const p = Math.min(1, (t - t0) / dur); setN(Math.round(target * (1 - (1 - p) ** 3))); if (p < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, ready]);
  return <>{n.toLocaleString()}{suffix}</>;
}

// ── 3D journal volume ───────────────────────────────────────────────────────
function Book3D({ issue, rot }) {
  const W = 210, H = 290, D = 34; // cover width/height, spine depth (px)
  const site = useSite();
  // admin-configured picture wins, then the current issue's cover, then the designed cover
  const cover = site.img('bookCoverImage') || (issue?.coverImage ? publicImage(issue.coverImage) : null);
  return (
    <Link to={issue ? `/issues/${issue.id}` : '/archive'} aria-label={issue ? `Open ${issue.title}` : 'Archive'}
      className="block [perspective:1400px]" style={{ width: W, height: H }}>
      <div className="relative h-full w-full transition-transform duration-500 ease-out [transform-style:preserve-3d] hover:[transform:rotateY(-12deg)_rotateX(4deg)_translateZ(20px)]"
        style={{ transform: `rotateY(${-28 + rot.y}deg) rotateX(${8 + rot.x}deg)` }}>
        {/* front cover */}
        <div className="absolute inset-0 overflow-hidden rounded-r-xl rounded-l-sm shadow-[0_40px_80px_-20px_rgba(0,0,0,0.75),0_0_60px_-10px_rgba(90,160,255,0.55)] ring-1 ring-white/30" style={{ transform: `translateZ(${D / 2}px)` }}>
          {cover ? <CoverImage src={cover} ratio={W / H} /> : (
            <div className="relative flex h-full w-full flex-col justify-between bg-[linear-gradient(155deg,#3b8ad0_0%,#1f4e79_45%,#12304f_100%)] p-5 text-white">
              <div className="pointer-events-none absolute inset-0 opacity-40 [background:radial-gradient(circle_at_80%_15%,rgba(245,176,65,0.55),transparent_45%),radial-gradient(circle_at_10%_90%,rgba(90,201,148,0.35),transparent_45%)]" />
              <svg viewBox="0 0 200 60" className="pointer-events-none absolute bottom-16 left-0 w-full opacity-30" aria-hidden="true"><path d="M0 60 L30 25 L50 40 L80 8 L110 38 L135 20 L165 45 L200 18 L200 60 Z" fill="white" /></svg>
              <div className="relative">
                <p className="text-[10px] font-semibold uppercase tracking-[0.25em] text-[#f5b041]">{site.bookTitleSmall}</p>
                <p className="mt-1 text-2xl font-bold leading-tight">{site.bookTitle}</p>
                <div className="mt-3 h-0.5 w-10 rounded bg-[#f5b041]" />
              </div>
              <div className="relative text-xs">
                <p className="font-semibold">{issue ? `Volume ${issue.volume} · Issue ${issue.issue}` : 'Archive'}</p>
                <p className="text-white/70">{issue?.year} · ISSN {site.issn}</p>
              </div>
            </div>
          )}
          {/* cover gloss */}
          <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(115deg,rgba(255,255,255,0.28)_0%,transparent_35%,transparent_70%,rgba(255,255,255,0.08)_100%)]" />
        </div>
        {/* spine */}
        <div className="absolute left-0 top-0 flex items-center justify-center rounded-l-sm bg-[linear-gradient(90deg,#0a1626,#16365a)] text-[10px] font-semibold uppercase tracking-[0.3em] text-[#f5b041]"
          style={{ width: D, height: H, transform: `rotateY(-90deg) translateZ(${D / 2}px)`, writingMode: 'vertical-rl' }}>
          {site.shortName} · {issue?.year}
        </div>
        {/* page edges */}
        <div className="absolute right-0 top-[4px] rounded-sm bg-[repeating-linear-gradient(90deg,#f8f5ee_0px,#f8f5ee_2px,#e7e1d4_3px)]"
          style={{ width: D - 4, height: H - 8, transform: `rotateY(90deg) translateZ(${W - D / 2 - 2}px)` }} />
        <div className="absolute left-0 top-0 rounded-sm bg-[repeating-linear-gradient(0deg,#f8f5ee_0px,#f8f5ee_2px,#e7e1d4_3px)]"
          style={{ width: W - 6, height: D - 4, transform: `rotateX(90deg) translateZ(${D / 2 - 2}px)` }} />
        {/* back cover */}
        <div className="absolute inset-0 rounded-l-xl rounded-r-sm bg-[#0a1626]" style={{ transform: `rotateY(180deg) translateZ(${D / 2}px)` }} />
      </div>
    </Link>
  );
}

function FloatChip({ icon: Icon, children, className, depth, rot }) {
  return (
    <div className={cx('absolute flex items-center gap-2 rounded-2xl border border-white/20 bg-white/10 px-3 py-2 text-xs font-medium text-white shadow-[0_10px_30px_-10px_rgba(0,0,0,0.5)] backdrop-blur-xl animate-[bjas-float_6s_ease-in-out_infinite]', className)}
      style={{ transform: `translate3d(${rot.y * depth}px, ${-rot.x * depth}px, 0)` }}>
      <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-white/15"><Icon className="h-3.5 w-3.5" /></span>
      {children}
    </div>
  );
}

// ── hero ────────────────────────────────────────────────────────────────────
function Hero({ issue, stats, win }) {
  const site = useSite();
  const [q, setQ] = useState('');
  const [rot, setRot] = useState({ x: 0, y: 0 });
  const nav = useNavigate();
  const ref = useRef(null);
  const onMove = (e) => {
    if (reducedMotion()) return;
    const r = ref.current.getBoundingClientRect();
    setRot({ x: ((e.clientY - r.top) / r.height - 0.5) * -10, y: ((e.clientX - r.left) / r.width - 0.5) * 16 });
  };
  const ridge = (depth) => ({ transform: `translate3d(${rot.y * depth}px, ${-rot.x * depth * 0.4}px, 0)` });
  return (
    <section ref={ref} onMouseMove={onMove} onMouseLeave={() => setRot({ x: 0, y: 0 })} data-keep-light
      className="relative isolate overflow-hidden rounded-[32px] bg-[#07111f] text-white shadow-[0_40px_100px_-40px_rgba(16,40,63,0.9)] ring-1 ring-white/10">
      {/* sky: aurora + stars */}
      <div className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute inset-0 bg-[radial-gradient(70%_60%_at_15%_0%,rgba(46,117,182,0.55),transparent_60%),radial-gradient(50%_50%_at_90%_10%,rgba(109,93,252,0.35),transparent_60%),radial-gradient(60%_50%_at_70%_100%,rgba(232,145,45,0.25),transparent_65%)]" />
        <div className="absolute inset-0 opacity-60 [background-image:radial-gradient(1px_1px_at_20%_30%,white,transparent),radial-gradient(1px_1px_at_70%_20%,white,transparent),radial-gradient(1.5px_1.5px_at_40%_12%,white,transparent),radial-gradient(1px_1px_at_85%_45%,white,transparent),radial-gradient(1px_1px_at_10%_60%,white,transparent),radial-gradient(1.5px_1.5px_at_55%_38%,white,transparent),radial-gradient(1px_1px_at_32%_52%,white,transparent),radial-gradient(1px_1px_at_92%_8%,white,transparent)]" />
        {/* Himalayan ridges – parallax layers */}
        <svg viewBox="0 0 1200 320" preserveAspectRatio="none" className="absolute bottom-0 left-[-5%] h-[55%] w-[110%] opacity-50" style={ridge(0.6)} aria-hidden="true">
          <path d="M0 320 L0 190 L90 120 L160 170 L260 70 L340 140 L430 60 L520 150 L600 95 L700 160 L790 50 L880 130 L960 90 L1060 150 L1140 100 L1200 130 L1200 320 Z" fill="#1d3a5c" />
          <path d="M260 70 L285 92 L300 84 L340 140 L300 110 Z M790 50 L815 78 L835 70 L880 130 L830 95 Z M430 60 L452 82 L470 76 L500 120 L465 92 Z" fill="#e8f0fa" opacity="0.5" />
        </svg>
        <svg viewBox="0 0 1200 320" preserveAspectRatio="none" className="absolute bottom-0 left-[-5%] h-[40%] w-[110%] opacity-80" style={ridge(1.2)} aria-hidden="true">
          <path d="M0 320 L0 220 L120 160 L220 210 L330 140 L450 200 L560 150 L680 215 L800 160 L920 210 L1040 170 L1200 220 L1200 320 Z" fill="#12263f" />
        </svg>
        <svg viewBox="0 0 1200 320" preserveAspectRatio="none" className="absolute bottom-0 left-[-5%] h-[26%] w-[110%]" style={ridge(2)} aria-hidden="true">
          <path d="M0 320 L0 250 L150 215 L300 255 L480 205 L640 250 L820 210 L1000 255 L1200 225 L1200 320 Z" fill="#0b1a2c" />
        </svg>
      </div>

      <div className="relative grid gap-10 px-6 pb-20 pt-10 sm:px-10 md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:pb-24 md:pt-14 lg:px-14">
        <div className="min-w-0">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-white/90 backdrop-blur">
            <Sparkles className="h-3.5 w-3.5 text-[#f5b041]" /> {site.heroBadge}
          </span>
          <h1 className="mt-5 text-4xl font-bold leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl">
            {site.heroTitle}{' '}
            <span className="bg-[linear-gradient(100deg,#ffd38a,#f5b041_35%,#ff8a5b_70%,#c4b5fd)] bg-clip-text text-transparent">{site.heroHighlight}</span>
            <br className="hidden sm:block" /> {site.heroTitleEnd}
          </h1>
          <p className="mt-4 max-w-xl text-base text-white/75 sm:text-lg">
            {site.heroSubtitle}
          </p>

          <form onSubmit={(e) => { e.preventDefault(); nav(`/search?q=${encodeURIComponent(q)}`); }}
            className="mt-7 flex max-w-xl items-center gap-2 rounded-2xl border border-white/15 bg-white/10 p-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.15)] backdrop-blur-xl focus-within:border-[#f5b041]/60">
            <SearchIcon className="ml-2.5 h-5 w-5 shrink-0 text-white/60" />
            <label htmlFor="home-q" className="sr-only">Search articles</label>
            <input id="home-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by title, author, keyword or ID"
              className="min-w-0 flex-1 bg-transparent px-1 py-2 text-sm text-white placeholder:text-white/50 focus:outline-none" />
            <button className="rounded-xl bg-white px-4 py-2 text-sm font-semibold text-[#10283f] shadow transition hover:bg-[#fff4df]">Search</button>
          </form>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            {/* raised 3D button */}
            <Link to="/submit" className="group relative inline-flex items-center gap-2 rounded-2xl bg-gradient-to-b from-[#f7b24f] to-[#e8912d] px-6 py-3 font-semibold text-white shadow-[0_6px_0_#a85f12,0_14px_30px_-8px_rgba(232,145,45,0.8)] transition-all active:translate-y-[6px] active:shadow-[0_0_0_#a85f12,0_6px_16px_-8px_rgba(232,145,45,0.8)] hover:-translate-y-0.5">
              <Upload className="h-5 w-5" /> Upload Manuscript
            </Link>
            <Link to="/track" className="inline-flex items-center gap-1.5 rounded-2xl border border-white/20 bg-white/10 px-5 py-3 text-sm font-medium text-white backdrop-blur transition hover:bg-white/20">
              Track a submission <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>

        {/* 3D scene: journal volume + floating glass chips */}
        <div className="relative mx-auto hidden h-[360px] w-[340px] items-center justify-center sm:flex">
          <div className="absolute h-64 w-64 rounded-full bg-[radial-gradient(circle,rgba(90,160,255,0.55),rgba(109,93,252,0.25)_50%,transparent_70%)] blur-2xl" />
          <div className="animate-[bjas-float_7s_ease-in-out_infinite]"><Book3D issue={issue} rot={rot} /></div>
          <FloatChip icon={BookOpen} className="-left-6 top-6" depth={1.6} rot={rot}>{issue ? `${issue.articles.length} articles · Vol ${issue.volume}` : 'Archive'}</FloatChip>
          <FloatChip icon={Eye} className="-right-8 top-24 [animation-delay:-2s]" depth={2.2} rot={rot}>{(stats?.views ?? 0).toLocaleString()} views</FloatChip>
          <FloatChip icon={ShieldCheck} className="-left-16 top-[46%] [animation-delay:-4s]" depth={1.2} rot={rot}>{site.heroChip}</FloatChip>
          <FloatChip icon={Globe2} className="-bottom-3 right-2 [animation-delay:-1s]" depth={2.6} rot={rot}>ISSN {site.issn}</FloatChip>
        </div>
      </div>

      {win && (
        <div className="relative border-t border-white/10 bg-white/5 px-6 py-3 text-sm text-white/75 backdrop-blur-xl sm:px-10 lg:px-14">
          <CalendarDays className="mr-1.5 inline h-4 w-4 text-[#f5b041]" />
          Submission timeline for this issue: <strong className="text-white">{fmtDate(win.from)} – {fmtDate(win.to)}</strong>. {win.note}
        </div>
      )}
    </section>
  );
}

// ── stats ribbon ────────────────────────────────────────────────────────────
function StatsRibbon({ stats }) {
  if (!stats) return null;
  const items = [
    [BookOpen, 'Articles published', stats.published, '', 'from-[#2e75b6] to-[#6d5dfc]'],
    [Eye, 'Article views', stats.views, '', 'from-[#e8912d] to-[#ff6b5b]'],
    [Download, 'Downloads', stats.downloads, '', 'from-[#3a9d6a] to-[#5ac994]'],
    [Globe2, 'Countries reached', stats.visitorsByCountry?.length || 0, '', 'from-[#8064a2] to-[#c4b5fd]'],
  ];
  return (
    <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {items.map(([Icon, label, value, suffix, grad]) => (
        <Tilt key={label} max={10} className="glass rounded-3xl p-4 sm:p-5">
          <div className="flex items-center gap-3 [transform:translateZ(30px)] sm:gap-4">
            <span className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br text-white shadow-lg sm:h-12 sm:w-12', grad)}><Icon className="h-5 w-5" /></span>
            <div className="min-w-0">
              <p className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl"><CountUp value={value} suffix={suffix} /></p>
              <p className="text-xs font-medium leading-tight text-slate-500">{label}</p>
            </div>
          </div>
        </Tilt>
      ))}
    </section>
  );
}

// ── article card (3D tilt) ──────────────────────────────────────────────────
function ArticleTile({ a, index }) {
  return (
    <Tilt max={6} className="glass group rounded-3xl">
      <Link to={`/articles/${a.id}`} className="flex gap-4 p-5 [transform:translateZ(24px)]">
        <span className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#10283f] to-[#2e75b6] font-mono text-sm font-bold text-white shadow-lg shadow-[#2e75b6]/30 sm:flex">
          {String(index + 1).padStart(2, '0')}
        </span>
        <div className="min-w-0 flex-1">
          <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
            {a.section && <Badge tone="blue">{a.section}</Badge>}
            {a.categories?.map((c) => <Badge key={c}>{c}</Badge>)}
          </div>
          <h3 className="text-base font-semibold leading-snug text-slate-900 transition group-hover:text-brand-600 sm:text-lg">{a.title}</h3>
          <p className="mt-1 text-sm text-slate-600"><AuthorsLine authors={a.authors} /></p>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
            {a.pages && <span>pp. {a.pages}</span>}
            <span>{fmtDate(a.publishedAt)}</span>
            <span className="inline-flex items-center gap-1"><Eye className="h-3.5 w-3.5" />{a.views}</span>
            <span className="inline-flex items-center gap-1"><Download className="h-3.5 w-3.5" />{a.downloads}</span>
            {a.citedByCount > 0 && <span className="inline-flex items-center gap-1"><Quote className="h-3.5 w-3.5" />Cited by {a.citedByCount}</span>}
          </div>
        </div>
        <ArrowRight className="mt-1 hidden h-5 w-5 shrink-0 text-slate-300 transition group-hover:translate-x-1 group-hover:text-brand-600 sm:block" />
      </Link>
    </Tilt>
  );
}

// ── open-call ticket ────────────────────────────────────────────────────────
function CallTicket({ c }) {
  const days = Math.max(0, Math.ceil((new Date(c.isOpen ? c.closeDate : c.openDate) - new Date()) / 86400000));
  return (
    <Tilt max={6} className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#6d5dfc] via-[#4a63d8] to-[#1f4e79] text-white shadow-[0_20px_40px_-18px_rgba(109,93,252,0.8)]" data-keep-light>
      <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-white/15 blur-2xl" />
      {/* ticket notches */}
      <span className="absolute -left-3 top-1/2 h-6 w-6 -translate-y-1/2 rounded-full bg-[#eef3f9] dark:bg-[#07090f]" />
      <span className="absolute -right-3 top-1/2 h-6 w-6 -translate-y-1/2 rounded-full bg-[#eef3f9] dark:bg-[#07090f]" />
      <div className="relative flex [transform:translateZ(20px)]">
        <div className="min-w-0 flex-1 p-5">
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-white/70">Call for abstracts</p>
          <p className="mt-1 font-semibold leading-snug">{c.title}</p>
          <p className="mt-1 text-xs text-white/75">{c.venue} · {fmtDate(c.eventFrom)}</p>
          {c.isOpen && <Link to={`/app/abstracts/new?eventId=${c.id}`} className="mt-3 inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-xs font-semibold text-[#4a3fd0] transition hover:bg-white/90">Submit abstract <ArrowRight className="h-3 w-3" /></Link>}
        </div>
        <div className="flex w-24 shrink-0 flex-col items-center justify-center border-l border-dashed border-white/35 px-2 text-center">
          <p className="text-3xl font-bold">{days}</p>
          <p className="text-[10px] uppercase tracking-wide text-white/75">days {c.isOpen ? 'left' : 'to open'}</p>
        </div>
      </div>
    </Tilt>
  );
}

const ANN_DOT = { CALL_FOR_PAPERS: 'bg-emerald-500', CALL_FOR_ABSTRACTS: 'bg-violet-500', CALL_FOR_PROPOSALS: 'bg-amber-500' };

export default function Home() {
  const { data, error, loading } = useApi('/public/home');
  const { data: stats } = useApi('/public/stats');
  if (loading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  const issue = data.currentIssue;

  return (
    <div className="space-y-10">
      <Hero issue={issue} stats={stats} win={data.submissionWindow} />
      <StatsRibbon stats={stats} />

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section className="min-w-0">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-saffron-500">{issue ? `Vol ${issue.volume} · Issue ${issue.issue} · ${issue.year}` : 'Current issue'}</p>
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{issue ? issue.title : 'Current Issue'}</h2>
              {issue && <p className="mt-1 text-sm text-slate-500">{issue.description} · Published {fmtDate(issue.publishedAt)}</p>}
            </div>
            <Link to="/archive" className="glass inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium text-slate-700 transition hover:-translate-y-0.5">View archive <ArrowRight className="h-4 w-4" /></Link>
          </div>
          {issue ? (
            issue.articles.length
              ? <div className="space-y-4">{issue.articles.map((a, i) => <ArticleTile key={a.id} a={a} index={i} />)}</div>
              : <Empty title="No articles in this issue yet" />
          ) : <Empty title="No issue has been published yet" />}
        </section>

        <aside className="space-y-6">
          {data.openCalls.length > 0 && (
            <div className="space-y-4">
              {data.openCalls.map((c) => <CallTicket key={c.id} c={c} />)}
            </div>
          )}

          <section className="glass rounded-3xl p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900"><Megaphone className="h-4 w-4" />Announcements</h2>
              <Link to="/announcements" className="text-xs font-medium text-brand-600 hover:underline">All</Link>
            </div>
            {data.announcements.length ? (
              <ol className="relative space-y-5 border-l border-slate-200 pl-5">
                {data.announcements.slice(0, 4).map((a) => (
                  <li key={a.id} className="relative">
                    <span className={cx('absolute -left-[26px] top-1 h-3 w-3 rounded-full ring-4 ring-white/70', ANN_DOT[a.type] || 'bg-brand-500')} />
                    <p className="text-[11px] font-medium text-slate-400">{fmtDate(a.publishFrom)} · {humanize(a.type)}</p>
                    <p className="mt-0.5 text-sm font-semibold leading-snug text-slate-800">{a.title}</p>
                    <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">{a.body}</p>
                    {a.type === 'CALL_FOR_PAPERS' && <Link to="/submit" className="mt-1 inline-block text-xs font-medium text-brand-600 hover:underline">Upload manuscript →</Link>}
                    {a.type === 'CALL_FOR_ABSTRACTS' && a.eventId && <Link to={`/app/abstracts/new?eventId=${a.eventId}`} className="mt-1 inline-block text-xs font-medium text-brand-600 hover:underline">Submit an abstract →</Link>}
                  </li>
                ))}
              </ol>
            ) : <p className="text-sm text-slate-400">No announcements.</p>}
          </section>

          <section className="glass rounded-3xl p-5">
            <h2 className="mb-3 text-sm font-semibold text-slate-900">About the journal</h2>
            <div className="flex flex-wrap gap-2">
              {[...data.pages.map((p) => [p.title, `/page/${p.slug}`]), ['Statistics', '/statistics']].map(([t, to]) => (
                <Link key={to} to={to} className="rounded-full bg-white/60 px-3 py-1.5 text-xs font-medium text-slate-700 ring-1 ring-slate-900/5 transition hover:-translate-y-0.5 hover:bg-white/80">{t}</Link>
              ))}
            </div>
          </section>

          <JournalCalendar />
          <ImportantLinks />
        </aside>
      </div>
    </div>
  );
}
