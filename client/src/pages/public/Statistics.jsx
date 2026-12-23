// Public statistics – "data observatory" design:
//   • dark-glass observatory band with an orbit/constellation motif, glowing SVG gauges
//     (acceptance rate, impact factor) and count-up KPI orbs
//   • Reach / Output sections with charts in glass panels (ChartView keeps PNG/SVG export)
//   • Leaderboards: podium-style ranked lists with medals and proportional glass bars
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, Download, Eye, FileStack, Globe2, Medal, Quote, Radar, Telescope } from 'lucide-react';
import { useApi } from '../../lib/hooks';
import { useSite } from '../../lib/site';
import { ErrorBox, Spinner, cx } from '../../components/ui';
import { ChartView } from '../../components/workflow';
import Tilt from '../../components/Tilt';

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// eased 0→1 progress, once on mount (instant when reduced motion is preferred)
function useProgress(duration = 1400) {
  const [p, setP] = useState(() => (reducedMotion() ? 1 : 0));
  useEffect(() => {
    if (reducedMotion()) return undefined;
    let raf; const t0 = performance.now();
    const tick = (t) => { const x = Math.min(1, (t - t0) / duration); setP(1 - (1 - x) ** 3); if (x < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [duration]);
  return p;
}

function CountUp({ value, decimals = 0, suffix = '' }) {
  const p = useProgress();
  const v = (Number(value) || 0) * p;
  return <>{v.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}{suffix}</>;
}

// ── radial gauge ────────────────────────────────────────────────────────────
function Gauge({ label, value, max, display, sub, from, to, id }) {
  const p = useProgress(1600);
  const has = value != null;
  const frac = has ? Math.max(0, Math.min(1, value / max)) : 0;
  const r = 52, c = 2 * Math.PI * r, arc = c * 0.75; // 270° arc
  return (
    <figure className="flex flex-col items-center" role="img" aria-label={`${label}: ${has ? display(1) : 'not available'}`}>
      <div className="relative h-36 w-36 sm:h-40 sm:w-40">
        <svg viewBox="0 0 128 128" className="h-full w-full rotate-[135deg]" aria-hidden="true">
          <defs>
            <linearGradient id={id} x1="0" x2="1" y1="0" y2="1"><stop offset="0%" stopColor={from} /><stop offset="100%" stopColor={to} /></linearGradient>
            <filter id={`${id}-glow`}><feGaussianBlur stdDeviation="3" /></filter>
          </defs>
          <circle cx="64" cy="64" r={r} fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="10" strokeDasharray={`${arc} ${c}`} strokeLinecap="round" />
          {has && <>
            <circle cx="64" cy="64" r={r} fill="none" stroke={`url(#${id})`} strokeWidth="10" strokeLinecap="round" strokeDasharray={`${arc * frac * p} ${c}`} filter={`url(#${id}-glow)`} opacity="0.7" />
            <circle cx="64" cy="64" r={r} fill="none" stroke={`url(#${id})`} strokeWidth="10" strokeLinecap="round" strokeDasharray={`${arc * frac * p} ${c}`} />
          </>}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-3xl font-bold tracking-tight">{has ? display(p) : '—'}</span>
          <span className="mt-0.5 text-[10px] uppercase tracking-[0.18em] text-white/60">{sub}</span>
        </div>
      </div>
      <figcaption className="mt-1 text-sm font-medium text-white/85">{label}</figcaption>
    </figure>
  );
}

// ── observatory band ────────────────────────────────────────────────────────
function Observatory({ s }) {
  const { journalName } = useSite();
  const orbs = [
    [BookOpen, 'Articles', s.published, 'from-[#2e75b6] to-[#6d5dfc]'],
    [FileStack, 'Submissions', s.submissions, 'from-[#0ea5e9] to-[#2e75b6]'],
    [Eye, 'Views', s.views, 'from-[#e8912d] to-[#ff6b5b]'],
    [Download, 'Downloads', s.downloads, 'from-[#3a9d6a] to-[#5ac994]'],
    [Quote, 'BJAS citations', s.citations, 'from-[#c026d3] to-[#8064a2]'],
    [Globe2, 'Countries', s.visitorsByCountry.length, 'from-[#8064a2] to-[#c4b5fd]'],
  ];
  return (
    <section data-keep-light aria-labelledby="obs-title" className="relative isolate overflow-hidden rounded-[32px] bg-[#060b18] px-5 py-8 text-white shadow-[0_40px_100px_-40px_rgba(16,40,63,0.9)] ring-1 ring-white/10 sm:px-8 sm:py-10">
      {/* orbit + constellation motif */}
      <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden="true">
        <div className="absolute inset-0 bg-[radial-gradient(60%_70%_at_85%_10%,rgba(109,93,252,0.35),transparent_60%),radial-gradient(50%_60%_at_0%_100%,rgba(46,117,182,0.4),transparent_60%)]" />
        <svg viewBox="0 0 800 400" className="absolute -right-24 -top-24 h-[140%] w-auto opacity-40" preserveAspectRatio="xMidYMid meet">
          {[90, 150, 210, 270].map((r, i) => <ellipse key={r} cx="560" cy="160" rx={r * 1.3} ry={r * 0.55} fill="none" stroke="white" strokeOpacity={0.25 - i * 0.04} strokeDasharray={i % 2 ? '2 8' : 'none'} transform={`rotate(-18 560 160)`} />)}
          {/* constellation */}
          <polyline points="120,90 190,60 250,110 320,80 380,140" fill="none" stroke="white" strokeOpacity="0.35" strokeWidth="1" />
          {[[120, 90], [190, 60], [250, 110], [320, 80], [380, 140], [470, 40], [650, 320], [720, 250]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="2.5" fill="white" />)}
          <circle cx="560" cy="160" r="6" fill="#f5b041" />
          <circle cx="736" cy="128" r="4" fill="#c4b5fd" className="motion-safe:animate-pulse" />
        </svg>
        <div className="absolute inset-0 opacity-50 [background-image:radial-gradient(1px_1px_at_12%_20%,white,transparent),radial-gradient(1px_1px_at_40%_70%,white,transparent),radial-gradient(1.5px_1.5px_at_75%_55%,white,transparent),radial-gradient(1px_1px_at_92%_85%,white,transparent),radial-gradient(1px_1px_at_55%_15%,white,transparent)]" />
      </div>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-white/85 backdrop-blur">
            <Telescope className="h-3.5 w-3.5 text-[#f5b041]" /> Live journal observatory
          </span>
          <h1 id="obs-title" className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">
            Journal <span className="bg-[linear-gradient(100deg,#ffd38a,#f5b041_40%,#c4b5fd)] bg-clip-text text-transparent">statistics</span>
          </h1>
          <p className="mt-2 max-w-lg text-sm text-white/70">Live figures for the {journalName} – submissions, reach and citations, updated in real time.</p>
        </div>
      </div>

      <div className="mt-8 grid items-center gap-8 lg:grid-cols-[auto_minmax(0,1fr)]">
        <div className="flex justify-center gap-4 sm:gap-8">
          <Gauge id="g-accept" label="Acceptance rate" value={s.acceptanceRate} max={100} from="#5ac994" to="#2e75b6"
            display={(p) => `${Math.round((s.acceptanceRate ?? 0) * p)}%`} sub="of decisions" />
          <Gauge id="g-impact" label="Impact factor" value={s.impactFactor} max={Math.max(2, Math.ceil(s.impactFactor ?? 0))} from="#f5b041" to="#c026d3"
            display={(p) => ((s.impactFactor ?? 0) * p).toFixed(2)} sub="2-year" />
        </div>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {orbs.map(([Icon, label, value, grad]) => (
            <li key={label} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.06] p-3 backdrop-blur-xl transition hover:bg-white/[0.1]">
              <span className={cx('relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br shadow-[0_0_20px_-2px_rgba(255,255,255,0.35)]', grad)}>
                <Icon className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-xl font-bold leading-none tracking-tight"><CountUp value={value} /></p>
                <p className="mt-1 text-[11px] leading-tight text-white/60">{label}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

// ── section + panels ────────────────────────────────────────────────────────
function SectionTitle({ icon: Icon, kicker, title, id }) {
  return (
    <div className="mb-4 flex items-end gap-3">
      <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-[#10283f] to-[#2e75b6] text-white shadow-lg shadow-[#2e75b6]/30"><Icon className="h-5 w-5" /></span>
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-saffron-500">{kicker}</p>
        <h2 id={id} className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">{title}</h2>
      </div>
    </div>
  );
}

function ChartPanel({ title, chart, name, className, height = 260 }) {
  return (
    <Tilt max={3} glare={false} scale={1} className={cx('glass rounded-3xl p-5', className)}>
      <h3 className="mb-2 text-sm font-semibold text-slate-800">{title}</h3>
      <ChartView chart={{ title, ...chart }} exportName={name} height={height} />
    </Tilt>
  );
}

// ── leaderboards ────────────────────────────────────────────────────────────
const MEDALS = ['from-[#ffd76a] to-[#e8a317]', 'from-[#e5e7eb] to-[#9ca3af]', 'from-[#f0b38a] to-[#b8693a]'];

function Leaderboard({ title, icon: Icon, rows, metric, unit, accent }) {
  const max = Math.max(1, ...rows.map((r) => r[metric] || 0));
  return (
    <section className="glass flex flex-col rounded-3xl p-5" aria-label={title}>
      <div className="mb-4 flex items-center gap-2">
        <span className={cx('flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br text-white', accent)}><Icon className="h-4 w-4" /></span>
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      </div>
      {rows.length ? (
        <ol className="space-y-3">
          {rows.map((r, i) => (
            <li key={r.id}>
              <Link to={`/articles/${r.id}`} className="group block">
                <div className="flex items-start gap-3">
                  {i < 3
                    ? <span className={cx('flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br text-xs font-bold text-white shadow-md ring-2 ring-white/70', MEDALS[i])} aria-label={`Rank ${i + 1}`}>{i + 1}</span>
                    : <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/60 text-xs font-semibold text-slate-500 ring-1 ring-slate-900/5" aria-label={`Rank ${i + 1}`}>{i + 1}</span>}
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-sm font-medium leading-snug text-slate-800 group-hover:text-brand-600">{r.title}</p>
                    <div className="mt-1.5 flex items-center gap-2">
                      <span className="h-2 flex-1 overflow-hidden rounded-full bg-slate-900/[0.06]">
                        <span className={cx('block h-full rounded-full bg-gradient-to-r', accent)} style={{ width: `${Math.max(4, ((r[metric] || 0) / max) * 100)}%` }} />
                      </span>
                      <span className="w-14 shrink-0 text-right text-xs font-semibold tabular-nums text-slate-600">{(r[metric] || 0).toLocaleString()} {unit}</span>
                    </div>
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ol>
      ) : <p className="py-6 text-center text-sm text-slate-400">No data yet</p>}
    </section>
  );
}

export default function Statistics() {
  const { data: s, error, loading } = useApi('/public/stats');
  if (loading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  const countries = s.visitorsByCountry.map((v) => ({ name: v.country, value: v.visits }));
  const engagement = [{ name: 'Views', value: s.views }, { name: 'Downloads', value: s.downloads }].filter((d) => d.value);

  return (
    <div className="space-y-10">
      <Observatory s={s} />

      <section aria-labelledby="reach-title">
        <SectionTitle icon={Radar} kicker="Who reads BJAS" title="Reach" id="reach-title" />
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <ChartPanel title="Reader engagement – views vs downloads" chart={{ type: 'pie', data: engagement }} name="bjas-views-vs-downloads" />
          <ChartPanel title="Visitors by country (share)" chart={{ type: 'pie', data: countries }} name="bjas-visitors-share" />
          <ChartPanel title="Visitors by country" chart={{ type: 'bar', data: countries }} name="bjas-visitors-by-country" className="md:col-span-2" height={240} />
        </div>
      </section>

      <section aria-labelledby="output-title">
        <SectionTitle icon={BookOpen} kicker="What BJAS publishes" title="Output" id="output-title" />
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <ChartPanel title="Published articles by category" chart={{ type: 'pie', data: s.articlesByCategory }} name="bjas-articles-by-category" />
          <ChartPanel title="Published articles by section" chart={{ type: 'pie', data: s.articlesBySection }} name="bjas-articles-by-section" />
          <ChartPanel title="Submission outcomes" chart={{ type: 'pie', data: s.submissionOutcome }} name="bjas-submission-outcomes" className="md:col-span-2" />
        </div>
      </section>

      <section aria-labelledby="leaders-title">
        <SectionTitle icon={Medal} kicker="Most influential articles" title="Leaderboards" id="leaders-title" />
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <Leaderboard title="Most cited" icon={Quote} rows={s.mostCited} metric="citations" unit="" accent="from-[#c026d3] to-[#6d5dfc]" />
          <Leaderboard title="Most viewed" icon={Eye} rows={s.mostViewed} metric="views" unit="" accent="from-[#f5b041] to-[#ff6b5b]" />
          <Leaderboard title="Most downloaded" icon={Download} rows={s.mostDownloaded} metric="downloads" unit="" accent="from-[#3a9d6a] to-[#5ac994]" />
        </div>
      </section>
    </div>
  );
}
