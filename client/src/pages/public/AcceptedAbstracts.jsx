// Accepted abstracts – "conference programme": every event gets a boarding-pass style glass
// header (big date block, venue, count), and its accepted abstracts are laid out as programme
// sessions (alphabetical by title – the public list carries no categories) that collapse/expand.
import { useMemo, useState } from 'react';
import { CalendarDays, ChevronDown, MapPin, Mic2, ScrollText, Users } from 'lucide-react';
import { useApi } from '../../lib/hooks';
import { fmtDate } from '../../lib/format';
import { ErrorBox, Spinner, cx } from '../../components/ui';
import Tilt from '../../components/Tilt';

const SESSION_SIZE = 6;

// split abstracts (sorted by title) into programme sessions labelled by their initial-letter range
function toSessions(abstracts) {
  const sorted = [...abstracts].sort((a, b) => a.title.localeCompare(b.title));
  const out = [];
  for (let i = 0; i < sorted.length; i += SESSION_SIZE) {
    const items = sorted.slice(i, i + SESSION_SIZE);
    const from = items[0].title.trim()[0]?.toUpperCase() || '#';
    const to = items[items.length - 1].title.trim()[0]?.toUpperCase() || '#';
    out.push({ n: out.length + 1, range: from === to ? from : `${from}–${to}`, items, start: i });
  }
  return out;
}

function DateBlock({ from, to }) {
  const a = new Date(from), b = new Date(to);
  const sameMonth = a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear();
  return (
    <div className="flex shrink-0 flex-col items-center justify-center px-6 py-5 text-center">
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-white/70">{a.toLocaleDateString('en-GB', { month: 'short' })}{!sameMonth && ` – ${b.toLocaleDateString('en-GB', { month: 'short' })}`}</p>
      <p className="text-4xl font-bold leading-none tracking-tight sm:text-5xl">{a.getDate()}{a.getDate() !== b.getDate() || !sameMonth ? <span className="text-2xl text-white/70 sm:text-3xl">–{b.getDate()}</span> : null}</p>
      <p className="mt-1 text-xs font-medium text-white/70">{b.getFullYear()}</p>
    </div>
  );
}

// boarding-pass style event header
function EventPass({ e }) {
  return (
    <Tilt max={4} scale={1.004} data-keep-light
      className="relative overflow-hidden rounded-[28px] bg-gradient-to-r from-[#10283f] via-[#1f4e79] to-[#2e75b6] text-white shadow-[0_28px_70px_-30px_rgba(31,78,121,0.9)] ring-1 ring-white/15">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_90%_at_100%_0%,rgba(245,176,65,0.35),transparent_60%)]" />
      <div className="relative flex flex-col sm:flex-row [transform:translateZ(18px)]">
        <div className="min-w-0 flex-1 p-6 sm:p-7">
          <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#f5b041]"><Mic2 className="h-3.5 w-3.5" />Research symposium · Programme</p>
          <h2 className="mt-2 text-2xl font-bold leading-tight tracking-tight sm:text-3xl">{e.title}</h2>
          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm text-white/80">
            <span className="inline-flex items-center gap-1.5"><MapPin className="h-4 w-4 text-[#f5b041]" />{e.venue}</span>
            <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-4 w-4 text-[#f5b041]" />{fmtDate(e.eventFrom)} – {fmtDate(e.eventTo)}</span>
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold ring-1 ring-white/25">{e.abstracts.length} accepted abstract{e.abstracts.length === 1 ? '' : 's'}</span>
            <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold ring-1 ring-white/25">{Math.max(1, Math.ceil(e.abstracts.length / SESSION_SIZE))} session{Math.ceil(e.abstracts.length / SESSION_SIZE) > 1 ? 's' : ''}</span>
          </div>
        </div>
        {/* perforation + stub */}
        <div className="relative border-t-2 border-dashed border-white/30 sm:border-l-2 sm:border-t-0">
          <span aria-hidden="true" className="absolute -left-3 -top-3 hidden h-6 w-6 rounded-full bg-[#eef3f9] sm:block dark:bg-[#07090f]" />
          <span aria-hidden="true" className="absolute -bottom-3 -left-3 hidden h-6 w-6 rounded-full bg-[#eef3f9] sm:block dark:bg-[#07090f]" />
          <DateBlock from={e.eventFrom} to={e.eventTo} />
        </div>
      </div>
    </Tilt>
  );
}

function Session({ s, open, onToggle, eventId }) {
  const id = `ev${eventId}-s${s.n}`;
  return (
    <section className="glass overflow-hidden rounded-3xl">
      <h3>
        <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={id}
          className="flex w-full items-center gap-4 px-5 py-4 text-left transition hover:bg-white/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500">
          <span className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-2xl bg-gradient-to-br from-[#f39a6d] to-[#e3643f] text-white shadow-md shadow-[#e3643f]/30" data-keep-light>
            <span className="text-[9px] font-semibold uppercase leading-none">Sess</span>
            <span className="text-lg font-bold leading-none">{s.n}</span>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold text-slate-900">Session {s.n}</span>
            <span className="block text-xs text-slate-500">Titles {s.range} · {s.items.length} presentation{s.items.length === 1 ? '' : 's'}</span>
          </span>
          <ChevronDown className={cx('h-5 w-5 shrink-0 text-slate-400 transition-transform motion-reduce:transition-none', open && 'rotate-180')} />
        </button>
      </h3>
      {open && (
        <ol id={id} className="border-t border-slate-900/5 px-3 pb-3 pt-1 sm:px-5">
          {s.items.map((a, i) => (
            <li key={a.code} className="relative flex gap-4 border-l-2 border-dashed border-slate-300/70 py-3 pl-5 ml-3">
              <span className="absolute -left-[9px] top-4 h-4 w-4 rounded-full border-2 border-white bg-[#e3643f] shadow" aria-hidden="true" />
              <div className="w-10 shrink-0 pt-0.5 text-right font-mono text-xs font-semibold text-slate-400">{String(s.start + i + 1).padStart(2, '0')}</div>
              <div className="min-w-0 flex-1">
                <p className="font-mono text-[11px] font-semibold tracking-wide text-brand-600">{a.code}</p>
                <p className="mt-0.5 font-semibold leading-snug text-slate-900">{a.title}</p>
                <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-sm text-slate-600">
                  <Users className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <span className="font-medium text-slate-800">{a.author || '—'}</span>
                  {a.coAuthors?.length > 0 && <span className="text-slate-500">with {a.coAuthors.join(', ')}</span>}
                </p>
                {a.affiliation && <p className="mt-0.5 text-xs text-slate-500">{a.affiliation}</p>}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function EventProgramme({ e }) {
  const sessions = useMemo(() => toSessions(e.abstracts), [e.abstracts]);
  const [open, setOpen] = useState(() => new Set([1]));
  const toggle = (n) => setOpen((s) => { const next = new Set(s); next.has(n) ? next.delete(n) : next.add(n); return next; });
  const allOpen = sessions.length > 0 && sessions.every((s) => open.has(s.n));
  return (
    <article className="space-y-4" aria-label={e.title}>
      <EventPass e={e} />
      {sessions.length ? (
        <>
          <div className="flex justify-end">
            <button type="button" onClick={() => setOpen(allOpen ? new Set() : new Set(sessions.map((s) => s.n)))} className="text-xs font-semibold text-brand-600 hover:underline">
              {allOpen ? 'Collapse all sessions' : 'Expand all sessions'}
            </button>
          </div>
          <div className="grid grid-cols-1 gap-4">
            {sessions.map((s) => <Session key={s.n} s={s} eventId={e.id} open={open.has(s.n)} onToggle={() => toggle(s.n)} />)}
          </div>
        </>
      ) : <p className="glass rounded-3xl px-5 py-8 text-center text-sm text-slate-500">No abstracts were accepted for this event.</p>}
    </article>
  );
}

function EmptyProgramme() {
  return (
    <div className="glass relative overflow-hidden rounded-[32px] px-6 py-16 text-center">
      <div className="pointer-events-none absolute left-1/2 top-6 h-40 w-40 -translate-x-1/2 rounded-full bg-[#e3643f]/20 blur-3xl" />
      <div className="relative mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-[#f39a6d] to-[#e3643f] text-white shadow-lg shadow-[#e3643f]/30" data-keep-light>
        <ScrollText className="h-7 w-7" />
      </div>
      <h2 className="relative mt-5 text-xl font-semibold text-slate-900">The programme is being prepared</h2>
      <p className="relative mx-auto mt-2 max-w-md text-sm text-slate-500">Accepted abstracts are published here once the symposium committee has endorsed them. Check the announcements for open calls.</p>
    </div>
  );
}

export default function AcceptedAbstracts() {
  const { data, error, loading } = useApi('/public/accepted-abstracts');
  if (loading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  return (
    <div className="space-y-8">
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-saffron-500">Symposium programme</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">Accepted abstracts</h1>
        <p className="mt-1 text-sm text-slate-500">Abstracts accepted for presentation at livestock research symposia.</p>
      </header>
      {data.length ? <div className="space-y-12">{data.map((e) => <EventProgramme key={e.id} e={e} />)}</div> : <EmptyProgramme />}
    </div>
  );
}
