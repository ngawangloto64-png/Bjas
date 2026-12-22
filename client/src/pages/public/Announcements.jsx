// Announcements – "glass bulletin board": a featured hero notice with a type-coloured glow,
// then a board of pinned glass notes (slightly rotated, washi tape per type) that straighten
// and lift on hover. Filter by type with glass segmented tabs.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BookOpenText, FileText, FlaskConical, Megaphone, Pin, Upload } from 'lucide-react';
import { useApi } from '../../lib/hooks';
import { fmtDate } from '../../lib/format';
import { Empty, ErrorBox, Spinner, cx } from '../../components/ui';
import Tilt from '../../components/Tilt';

const TYPES = [['ALL', 'All'], ['GENERAL', 'General'], ['CALL_FOR_PAPERS', 'Calls for papers'], ['CALL_FOR_ABSTRACTS', 'Calls for abstracts'], ['CALL_FOR_PROPOSALS', 'Calls for proposals']];

// per-type identity: label, icon, tape colour, glow, accent text
const LOOK = {
  CALL_FOR_PAPERS: { label: 'Call for papers', icon: BookOpenText, tape: 'bg-emerald-400/80', glow: 'rgba(58,157,106,0.55)', dot: 'bg-emerald-500', grad: 'from-[#2f9e6e] via-[#1f7a57] to-[#0f4d39]' },
  CALL_FOR_ABSTRACTS: { label: 'Call for abstracts', icon: FileText, tape: 'bg-violet-400/80', glow: 'rgba(124,92,252,0.55)', dot: 'bg-violet-500', grad: 'from-[#7c5cfc] via-[#5a46d6] to-[#2d2675]' },
  CALL_FOR_PROPOSALS: { label: 'Call for proposals', icon: FlaskConical, tape: 'bg-amber-400/80', glow: 'rgba(232,145,45,0.55)', dot: 'bg-amber-500', grad: 'from-[#f0a03c] via-[#d9772b] to-[#8a3f16]' },
  GENERAL: { label: 'Announcement', icon: Megaphone, tape: 'bg-sky-400/80', glow: 'rgba(46,117,182,0.55)', dot: 'bg-sky-500', grad: 'from-[#3b8ad0] via-[#1f4e79] to-[#10283f]' },
};
const look = (t) => LOOK[t] || LOOK.GENERAL;
const TILTS = ['-rotate-[1.6deg]', 'rotate-[1.2deg]', '-rotate-[0.6deg]', 'rotate-[1.8deg]', 'rotate-[0.4deg]', '-rotate-[1.2deg]'];

// small "tear-off calendar leaf" date badge
function DateLeaf({ date, onColour = false }) {
  const d = new Date(date);
  return (
    <div className={cx('w-12 shrink-0 overflow-hidden rounded-xl text-center shadow-md ring-1', onColour ? 'ring-white/40' : 'ring-slate-900/5')} aria-label={fmtDate(date)}>
      <div className={cx('py-0.5 text-[9px] font-bold uppercase tracking-wider text-white', onColour ? 'bg-white/25' : 'bg-[#e3643f]')}>{d.toLocaleDateString('en-GB', { month: 'short' })}</div>
      <div className={cx('py-1 text-lg font-bold leading-none', onColour ? 'bg-white/90 text-[#10283f]' : 'bg-white/80 text-slate-900')}>{d.getDate()}</div>
    </div>
  );
}

function Cta({ a, onColour }) {
  const cls = onColour
    ? 'inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-sm font-semibold text-[#10283f] shadow-lg shadow-black/10 transition hover:-translate-y-0.5'
    : 'inline-flex items-center gap-1 text-sm font-semibold text-brand-600 hover:underline';
  if (a.type === 'CALL_FOR_PAPERS') return <Link to="/submit" className={cls}><Upload className="h-4 w-4" />Upload manuscript</Link>;
  if (a.type === 'CALL_FOR_ABSTRACTS' && a.eventId) return <Link to={`/app/abstracts/new?eventId=${a.eventId}`} className={cls}>Submit an abstract <ArrowRight className="h-4 w-4" /></Link>;
  if (a.type === 'CALL_FOR_PROPOSALS') return <Link to="/app/proposals/new" className={cls}>Submit a proposal <ArrowRight className="h-4 w-4" /></Link>;
  return null;
}

// featured notice – large coloured glass card with a glow of its type's colour
function Featured({ a }) {
  const L = look(a.type);
  const Icon = L.icon;
  return (
    <Tilt max={4} scale={1.005} data-keep-light
      className={cx('relative overflow-hidden rounded-[32px] bg-gradient-to-br p-6 text-white ring-1 ring-white/25 sm:p-9', L.grad)}
      style={{ boxShadow: `0 30px 80px -30px ${L.glow}` }}>
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(90%_70%_at_0%_0%,rgba(255,255,255,0.28),transparent_55%)]" />
      <Icon className="pointer-events-none absolute -bottom-8 -right-6 h-48 w-48 text-white/10" aria-hidden="true" />
      <div className="relative flex flex-col gap-5 sm:flex-row sm:items-start [transform:translateZ(24px)]">
        <DateLeaf date={a.publishFrom} onColour />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1 text-xs font-semibold ring-1 ring-white/30 backdrop-blur"><Pin className="h-3.5 w-3.5" />Latest</span>
            <span className="rounded-full bg-black/15 px-3 py-1 text-xs font-medium">{L.label}</span>
          </div>
          <h2 className="mt-3 text-2xl font-bold leading-tight tracking-tight sm:text-3xl">{a.title}</h2>
          <p className="mt-3 max-w-3xl whitespace-pre-line text-sm leading-relaxed text-white/85 sm:text-base">{a.body}</p>
          <div className="mt-5"><Cta a={a} onColour /></div>
        </div>
      </div>
    </Tilt>
  );
}

// pinned note on the board
function Note({ a, i }) {
  const L = look(a.type);
  const Icon = L.icon;
  return (
    <article className={cx('glass group relative mb-6 break-inside-avoid rounded-3xl p-5 pt-7 transition-all duration-300 hover:z-10 hover:rotate-0 hover:-translate-y-1.5 hover:shadow-2xl motion-reduce:rotate-0 motion-reduce:transition-none', TILTS[i % TILTS.length])}>
      {/* washi tape */}
      <span aria-hidden="true" className={cx('absolute -top-2.5 left-1/2 h-5 w-20 -translate-x-1/2 rotate-[-3deg] rounded-sm opacity-90 shadow-sm [mask-image:linear-gradient(90deg,transparent_0,black_6%,black_94%,transparent_100%)]', L.tape)} />
      <div className="flex items-start gap-3">
        <DateLeaf date={a.publishFrom} />
        <div className="min-w-0 flex-1">
          <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <span className={cx('h-2 w-2 rounded-full', L.dot)} /><Icon className="h-3.5 w-3.5" />{L.label}
          </p>
          <h3 className="mt-1 font-semibold leading-snug text-slate-900">{a.title}</h3>
        </div>
      </div>
      <p className="mt-3 line-clamp-6 whitespace-pre-line text-sm leading-relaxed text-slate-600">{a.body}</p>
      {a.publishTo && <p className="mt-2 text-xs text-slate-400">Open until {fmtDate(a.publishTo)}</p>}
      <div className="mt-3"><Cta a={a} /></div>
    </article>
  );
}

export default function Announcements() {
  const { data, error, loading } = useApi('/public/announcements');
  const [tab, setTab] = useState('ALL');
  const counts = useMemo(() => Object.fromEntries(TYPES.map(([v]) => [v, v === 'ALL' ? (data || []).length : (data || []).filter((a) => a.type === v).length])), [data]);
  if (loading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  const rows = data.filter((a) => tab === 'ALL' || a.type === tab);
  const [featured, ...rest] = rows;

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-saffron-500">Notice board</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">Announcements</h1>
          <p className="mt-1 text-sm text-slate-500">News, calls for papers, abstracts and research proposals from BJAS and NLRC.</p>
        </div>
      </header>

      {/* glass segmented filter */}
      <div role="tablist" aria-label="Filter announcements" className="glass flex max-w-full gap-1 overflow-x-auto rounded-2xl p-1.5 [scrollbar-width:none]">
        {TYPES.map(([v, label]) => (
          <button key={v} type="button" role="tab" aria-selected={tab === v} onClick={() => setTab(v)}
            className={cx('inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
              tab === v ? 'bg-[#ffffff] text-[#0f172a] shadow-md ring-1 ring-slate-900/5' : 'text-slate-600 hover:bg-white/60 hover:text-slate-900')}>
            {v !== 'ALL' && <span className={cx('h-2 w-2 rounded-full', look(v).dot)} />}
            {label}
            <span className={cx('rounded-full px-1.5 text-[11px] font-semibold', tab === v ? 'bg-[#e8eef6] text-[#334155]' : 'bg-slate-500/10 text-slate-500')}>{counts[v]}</span>
          </button>
        ))}
      </div>

      {!rows.length ? <Empty title="No announcements in this category" /> : (
        <>
          <Featured a={featured} />
          {rest.length > 0 && (
            <section aria-label="Earlier announcements">
              <h2 className="mb-5 text-sm font-semibold uppercase tracking-wide text-slate-500">Pinned to the board</h2>
              <div className="columns-1 gap-6 pt-2 md:columns-2 xl:columns-3">
                {rest.map((a, i) => <Note key={a.id} a={a} i={i} />)}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
