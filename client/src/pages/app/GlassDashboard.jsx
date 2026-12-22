// Role dashboards – "glassy" layout shared by every role: greeting, warm hero card with progress ring,
// week calendar with schedule, and KPI glass cards with sparklines. Data: GET /dashboard → insights
// (server: services/roleInsights.js, and adminInsights() for System Admin).
import { Link, useNavigate } from 'react-router-dom';
import { ArrowUpRight, ArrowDownRight, Bell, BookOpen, CalendarDays, CheckCircle2, Clock, Download, Eye, FileStack, Mail, RefreshCw, ScrollText, ShieldAlert, UserPlus, Users, XCircle } from 'lucide-react';
import { useAuth } from '../../lib/auth';
import { cx } from '../../components/ui';

// primary / secondary actions per role (hero buttons + header pills)
const ACTIONS = {
  SYSTEM_ADMIN: [['Add user', '/app/admin/users', UserPlus], ['Activity log', '/app/admin/audit', ScrollText]],
  AUTHOR: [['Upload manuscript', '/submit', FileStack], ['My manuscripts', '/app/manuscripts', BookOpen]],
  EIC: [['Manuscripts', '/app/manuscripts', FileStack], ['Registration requests', '/app/admin/registration-requests', UserPlus]],
  EDITORIAL_BOARD: [['Manuscripts', '/app/manuscripts', FileStack], ['Reports', '/app/reports', ScrollText]],
  REVIEWER: [['My reviews', '/app/reviews', FileStack], ['Reports', '/app/reports', ScrollText]],
  COPY_EDITOR: [['Copy editing', '/app/manuscripts?status=COPY_EDITING', FileStack], ['Reports', '/app/reports', ScrollText]],
  PUBLISHER: [['Ready to publish', '/app/publish', BookOpen], ['Volumes & issues', '/app/publish/volumes', FileStack]],
  MEMBER_SECRETARY: [['Proposals', '/app/proposals', FileStack], ['Reports', '/app/reports?code=PROPOSALS', ScrollText]],
  LRAC_MEMBER_SECRETARY: [['External proposals', '/app/proposals', FileStack], ['Reports', '/app/reports?code=PROPOSALS', ScrollText]],
  COMMITTEE_MEMBER: [['Assigned proposals', '/app/proposals', FileStack], ['Reports', '/app/reports?code=PROPOSALS', ScrollText]],
  ABSTRACT_MANAGER: [['Abstracts', '/app/abstracts', FileStack], ['Calls / events', '/app/events', CalendarDays]],
  ABSTRACT_COMMITTEE: [['Assigned abstracts', '/app/abstracts', FileStack], ['Reports', '/app/reports?code=ABSTRACTS', ScrollText]],
  MANAGEMENT: [['Reports', '/app/reports', ScrollText], ['Scheduled reports', '/app/admin/report-schedules', Clock]],
  WEB_MANAGER: [['Website content', '/app/admin/cms', BookOpen], ['Public site', '/', Eye]],
};

// first name for the greeting, skipping honorifics ("Dr. Anita Sharma" → "Anita", "Dasho Tshering Penjor" → "Tshering")
const HONORIFICS = /^(dr|prof|professor|dasho|lopen|aum|ap|mr|mrs|ms|miss|sir|madam|hon)\.?$/i;
const firstName = (name = '') => (name.split(/\s+/).find((w) => w && !HONORIFICS.test(w)) || name).replace(/[,;:]+$/, '');

const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };
const initials = (n = '') => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

function Sparkline({ series, color = '#e8794f', className }) {
  if (!series?.length) return null;
  const w = 96, h = 34, max = Math.max(1, ...series);
  const pts = series.map((v, i) => [(i / (series.length - 1)) * w, h - 3 - (v / max) * (h - 8)]);
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className={className} aria-hidden="true">
      <defs><linearGradient id={`sg-${color.slice(1)}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity="0.28" /><stop offset="100%" stopColor={color} stopOpacity="0" /></linearGradient></defs>
      <path d={`${d} L${w},${h} L0,${h} Z`} fill={`url(#sg-${color.slice(1)})`} />
      <path d={d} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Avatar({ u, size = 34, className = '' }) {
  return u.image
    ? <img src={`/api/public/uploads/${u.image}`} alt={u.name} title={u.name} className={cx('rounded-full object-cover ring-2 ring-white shadow-md', className)} style={{ width: size, height: size }} />
    : <span title={u.name} className={cx('flex items-center justify-center rounded-full bg-gradient-to-br from-white to-[#ffe3d3] text-[11px] font-semibold text-[#b5502d] ring-2 ring-white shadow-md', className)} style={{ width: size, height: size }}>{initials(u.name)}</span>;
}

// progress ring with recently active users orbiting it
function OrbitRing({ pct, label = 'on track', users }) {
  const r = 58, c = 2 * Math.PI * r;
  const ring = 92; // orbit radius for avatars
  return (
    <div className="relative mx-auto h-[230px] w-[230px] shrink-0">
      <svg viewBox="0 0 160 160" className="absolute left-1/2 top-1/2 h-[160px] w-[160px] -translate-x-1/2 -translate-y-1/2 -rotate-90">
        <circle cx="80" cy="80" r={r} fill="none" stroke="rgba(255,255,255,0.25)" strokeWidth="10" />
        <circle cx="80" cy="80" r={r} fill="none" stroke="white" strokeWidth="10" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} className="transition-[stroke-dashoffset] duration-1000" />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-white">
        <span className="text-4xl font-semibold tracking-tight">{pct}%</span>
        <span className="text-xs text-white/80">{label}</span>
      </div>
      {users.slice(0, 6).map((u, i, arr) => {
        const a = (-90 + (360 / Math.max(arr.length, 1)) * i + 25) * (Math.PI / 180);
        return (
          <div key={u.id} className="absolute left-1/2 top-1/2 transition-transform hover:scale-110" style={{ transform: `translate(calc(-50% + ${Math.cos(a) * ring}px), calc(-50% + ${Math.sin(a) * ring}px))` }}>
            <Avatar u={u} />
          </div>
        );
      })}
    </div>
  );
}

function Hero({ hero, users, actions }) {
  const [primary, secondary] = actions;
  return (
    <section data-keep-light className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-[#f39a6d] via-[#ec7c55] to-[#e3643f] p-6 text-white shadow-[0_24px_60px_-24px_rgba(227,100,63,0.7)] ring-1 ring-white/30 sm:p-8 lg:col-span-2">
      {/* glass sheen */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_80%_at_0%_0%,rgba(255,255,255,0.35),transparent_55%)]" />
      <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-white/10 blur-2xl" />
      <div className="relative flex flex-col items-center gap-6 md:flex-row md:items-center">
        <div className="min-w-0 flex-1">
          <span className="inline-flex items-center gap-2 rounded-full bg-white/20 px-3 py-1 text-xs font-medium ring-1 ring-white/30 backdrop-blur">
            <span className="h-1.5 w-1.5 rounded-full bg-white" /> {hero.badge}
          </span>
          <h2 className="mt-4 text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
            {hero.title.lead} <em className="font-serif italic underline decoration-white/60 decoration-2 underline-offset-4">{hero.title.em}</em> {hero.title.tail}
          </h2>
          <p className="mt-2 max-w-md text-sm text-white/85">{hero.text}</p>
          <div className="mt-6 flex gap-8">
            {hero.stats.map(([v, l]) => (
              <div key={l}><p className="text-3xl font-semibold">{v}</p><p className="text-xs text-white/75">{l}</p></div>
            ))}
          </div>
          <div className="mt-6 flex flex-wrap gap-2">
            {primary && <Link to={primary[1]} className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-sm font-medium text-[#c4532f] shadow-lg shadow-black/10 transition hover:-translate-y-0.5">{primary[0]} <ArrowUpRight className="h-4 w-4" /></Link>}
            {secondary && (() => { const Icon = secondary[2]; return <Link to={secondary[1]} className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium text-white ring-1 ring-white/60 transition hover:bg-white/15"><Icon className="h-4 w-4" /> {secondary[0]}</Link>; })()}
          </div>
        </div>
        <OrbitRing pct={hero.ringPct} label={hero.ringLabel} users={users} />
      </div>
    </section>
  );
}

const KIND = { overdue: ['Overdue', 'bg-red-500/15 text-red-700', 'bg-red-500'], due: ['Due', 'bg-amber-500/15 text-amber-700', 'bg-amber-500'], deadline: ['Deadline', 'bg-[#ec7c55]/15 text-[#c4532f]', 'bg-[#ec7c55]'], event: ['Event', 'bg-violet-500/15 text-violet-700', 'bg-violet-500'], holiday: ['Holiday', 'bg-slate-500/15 text-slate-600', 'bg-slate-400'] };

function WeekCalendar({ schedule }) {
  const nav = useNavigate();
  const today = new Date();
  const monday = new Date(today); monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(monday); d.setDate(monday.getDate() + i); return d; });
  const same = (a, b) => a.toDateString() === b.toDateString();
  return (
    <section className="glass flex flex-col rounded-[28px] p-5">
      <div className="flex items-start justify-between">
        <div className="flex items-baseline gap-3">
          <span className="text-5xl font-semibold tracking-tight text-[#e3643f]">{String(today.getDate()).padStart(2, '0')}</span>
          <div>
            <p className="font-semibold text-slate-900">{today.toLocaleDateString('en-GB', { weekday: 'long' })}</p>
            <p className="text-xs text-slate-500">{today.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })} · {schedule.length} item{schedule.length === 1 ? '' : 's'}</p>
          </div>
        </div>
        <span className="rounded-xl bg-white/60 p-2 text-slate-500 ring-1 ring-slate-900/5"><CalendarDays className="h-4 w-4" /></span>
      </div>
      <div className="mt-4 grid grid-cols-7 gap-1 text-center">
        {days.map((d) => (
          <div key={d.toISOString()} className={cx('rounded-xl py-1.5', same(d, today) ? 'bg-gradient-to-b from-[#f39a6d] to-[#e3643f] text-white shadow-md shadow-[#e3643f]/30' : 'text-slate-600')}>
            <p className="text-[10px] font-semibold uppercase opacity-80">{d.toLocaleDateString('en-GB', { weekday: 'narrow' })}</p>
            <p className="text-sm font-semibold">{d.getDate()}</p>
          </div>
        ))}
      </div>
      <ul className="mt-4 flex-1 space-y-2">
        {schedule.length ? schedule.slice(0, 4).map((s, i) => {
          const [tag, tagCls, bar] = KIND[s.kind] || KIND.due;
          const at = new Date(s.at);
          return (
            <li key={i}>
              <button type="button" disabled={!s.link} onClick={() => s.link && nav(s.link)} className="flex w-full items-center gap-3 rounded-2xl bg-white/60 px-3 py-2 text-left ring-1 ring-slate-900/5 transition hover:bg-white/80 disabled:cursor-default">
                <span className="w-12 shrink-0 text-xs font-medium text-slate-500">{same(at, today) ? at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : at.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}</span>
                <span className={cx('h-8 w-1 shrink-0 rounded-full', bar)} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-slate-800">{s.title}</span>
                  {s.sub && <span className="block truncate text-xs text-slate-500">{s.sub}</span>}
                </span>
                <span className={cx('shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold', tagCls)}>{tag}</span>
              </button>
            </li>
          );
        }) : <li className="rounded-2xl bg-white/50 px-3 py-6 text-center text-sm text-slate-400">Nothing scheduled this week</li>}
      </ul>
    </section>
  );
}

const KPI_ICON = { users: Users, submissions: FileStack, overdue: ShieldAlert, delivery: Mail, files: FileStack, clock: Clock, eye: Eye, download: Download, check: CheckCircle2, alert: ShieldAlert, book: BookOpen, bell: Bell, x: XCircle, calendar: CalendarDays };

function KpiCard({ k }) {
  const Icon = KPI_ICON[k.icon] || KPI_ICON[k.key] || ScrollText;
  const up = (k.change ?? 0) >= 0;
  const body = (
    <div data-keep-light={k.accent || undefined} className={cx('group relative h-full overflow-hidden rounded-[24px] p-5 transition hover:-translate-y-1',
      k.accent ? 'bg-gradient-to-br from-[#f39a6d] to-[#e3643f] text-white shadow-[0_18px_40px_-18px_rgba(227,100,63,0.8)] ring-1 ring-white/30' : 'glass')}>
      {k.accent && <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(100%_70%_at_0%_0%,rgba(255,255,255,0.3),transparent_60%)]" />}
      <div className="relative flex items-center justify-between">
        <span className={cx('rounded-xl p-2', k.accent ? 'bg-white/20 ring-1 ring-white/30' : 'bg-white/70 text-slate-600 ring-1 ring-slate-900/5')}><Icon className="h-4 w-4" /></span>
        {k.change != null && (
          <span className={cx('inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-semibold', k.accent ? 'bg-white/20' : up ? 'bg-emerald-500/15 text-emerald-700' : 'bg-red-500/15 text-red-700')}>
            {up ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}{Math.abs(k.change)}%
          </span>
        )}
      </div>
      <div className="relative mt-5 flex items-end justify-between gap-2">
        <div className="min-w-0">
          <p className="text-3xl font-semibold tracking-tight">{k.value}</p>
          <p className={cx('mt-1 text-sm font-medium', k.accent ? 'text-white' : 'text-slate-800')}>{k.label}</p>
          <p className={cx('text-xs', k.accent ? 'text-white/80' : 'text-slate-500')}>{k.sub}</p>
        </div>
        <Sparkline series={k.series} color={k.accent ? '#ffffff' : up ? '#e8794f' : '#ef4444'} className="h-9 w-24 shrink-0" />
      </div>
    </div>
  );
  return k.link ? <Link to={k.link} className="block">{body}</Link> : body;
}

export default function GlassDashboard({ insights, attention, loading, onRefresh, children }) {
  const { user } = useAuth();
  const today = new Date();
  const actions = ACTIONS[insights.role] || [];
  const [primary, secondary] = actions;
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-slate-900">{greeting()}, {firstName(user?.name)}</h1>
          <p className="mt-1 text-sm text-slate-500">
            {insights.roleLabel} · {today.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })} · {attention} thing{attention === 1 ? '' : 's'} need{attention === 1 ? 's' : ''} your attention
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={onRefresh} title="Refresh" aria-label="Refresh" className="glass rounded-full p-2 text-slate-600 transition hover:-translate-y-0.5"><RefreshCw className={cx('h-4 w-4', loading && 'animate-spin')} /></button>
          {secondary && (() => { const Icon = secondary[2]; return <Link to={secondary[1]} className="glass inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium text-slate-700 transition hover:-translate-y-0.5"><Icon className="h-4 w-4" /> {secondary[0]}</Link>; })()}
          {primary && (() => { const Icon = primary[2]; return <Link to={primary[1]} className="inline-flex items-center gap-1.5 rounded-full bg-[#0f172a] px-4 py-2 text-sm font-medium text-white shadow-lg shadow-black/20 transition hover:-translate-y-0.5 dark:bg-[#f2f5f9] dark:text-[#0b0d12]"><Icon className="h-4 w-4" /> {primary[0]}</Link>; })()}
        </div>
      </header>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Hero hero={insights.hero} users={insights.people || []} actions={actions} />
        <WeekCalendar schedule={insights.schedule} />
      </div>

      {insights.kpis?.length > 0 && (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
          {insights.kpis.map((k) => <KpiCard key={k.key} k={k} />)}
        </div>
      )}
      {children}
    </div>
  );
}
