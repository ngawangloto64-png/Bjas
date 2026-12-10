// Public-portal sidebar widgets (as on the legacy BJAS site): journal calendar + important links.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, ChevronLeft, ChevronRight, ExternalLink, Link2 } from 'lucide-react';
import { useApi, useMaster } from '../lib/hooks';
import { Card, cx } from './ui';

const KIND = {
  EVENT: { label: 'Event', dot: 'bg-violet-500' },
  CALL_OPEN: { label: 'Opens', dot: 'bg-emerald-500' },
  DEADLINE: { label: 'Deadline', dot: 'bg-red-500' },
  ISSUE: { label: 'New issue', dot: 'bg-brand-500' },
  ANNOUNCEMENT: { label: 'Announcement', dot: 'bg-amber-500' },
  HOLIDAY: { label: 'Holiday', dot: 'bg-slate-400' },
};
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// expand multi-day items (events) onto each day they cover
function byDay(items) {
  const map = {};
  for (const it of items) {
    const start = new Date(it.date);
    const end = it.end ? new Date(it.end) : start;
    for (let d = new Date(start.getFullYear(), start.getMonth(), start.getDate()); d <= end && (end - start) / 86400000 < 60; d.setDate(d.getDate() + 1)) {
      (map[ymd(d)] ||= []).push(it);
    }
  }
  return map;
}

export function JournalCalendar() {
  const today = new Date();
  const [month, setMonth] = useState(new Date(today.getFullYear(), today.getMonth(), 1));
  const [selected, setSelected] = useState(ymd(today));
  const from = ymd(new Date(month.getFullYear(), month.getMonth(), 1));
  const to = ymd(new Date(month.getFullYear(), month.getMonth() + 2, 0)); // this + next month for "upcoming"
  const { data: items = [] } = useApi('/public/calendar', { from, to }, [from]);
  const days = useMemo(() => byDay(items || []), [items]);

  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const cells = Array.from({ length: 42 }, (_, i) => new Date(first.getFullYear(), first.getMonth(), i - first.getDay() + 1));
  const trimmed = cells[35].getMonth() !== month.getMonth() ? cells.slice(0, 35) : cells;
  const shift = (n) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
  const dayItems = days[selected] || [];
  const upcoming = (items || []).filter((i) => new Date(i.end || i.date) >= new Date(ymd(today))).slice(0, 4);

  return (
    <Card title={<span className="inline-flex items-center gap-2"><CalendarDays className="h-4 w-4" />Calendar</span>} bodyClass="p-4">
      <div className="mb-2 flex items-center justify-between">
        <button type="button" onClick={() => shift(-1)} className="rounded-lg p-1.5 text-slate-500 hover:bg-white/70" aria-label="Previous month"><ChevronLeft className="h-4 w-4" /></button>
        <button type="button" onClick={() => { setMonth(new Date(today.getFullYear(), today.getMonth(), 1)); setSelected(ymd(today)); }} className="text-sm font-semibold text-slate-800 hover:text-brand-700" title="Go to today">
          {month.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}
        </button>
        <button type="button" onClick={() => shift(1)} className="rounded-lg p-1.5 text-slate-500 hover:bg-white/70" aria-label="Next month"><ChevronRight className="h-4 w-4" /></button>
      </div>
      <div className="grid grid-cols-7 text-center text-[10px] font-semibold uppercase text-slate-400">{DAYS.map((d) => <span key={d} className="py-1">{d}</span>)}</div>
      <div className="grid grid-cols-7 gap-0.5">
        {trimmed.map((d) => {
          const k = ymd(d);
          const its = days[k] || [];
          const inMonth = d.getMonth() === month.getMonth();
          const isToday = k === ymd(today);
          return (
            <button key={k} type="button" onClick={() => setSelected(k)}
              className={cx('relative flex h-9 flex-col items-center justify-center rounded-lg text-xs transition', inMonth ? 'text-slate-700' : 'text-slate-300', k === selected ? 'bg-brand-700 text-white shadow' : 'hover:bg-white/80', isToday && k !== selected && 'font-bold text-brand-700 ring-1 ring-brand-300')}
              aria-label={`${d.toDateString()}${its.length ? `, ${its.length} item(s)` : ''}`}>
              {d.getDate()}
              {its.length > 0 && (
                <span className="absolute bottom-1 flex gap-0.5">
                  {[...new Set(its.map((i) => i.kind))].slice(0, 3).map((kd) => <span key={kd} className={cx('h-1 w-1 rounded-full', k === selected ? 'bg-white' : KIND[kd]?.dot)} />)}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="mt-3 border-t border-white/70 pt-3">
        <p className="mb-1.5 text-xs font-semibold text-slate-500">{new Date(selected).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        {dayItems.length ? <ItemList items={dayItems} /> : <p className="text-xs text-slate-400">Nothing scheduled.</p>}
      </div>
      {upcoming.length > 0 && (
        <div className="mt-3 border-t border-white/70 pt-3">
          <p className="mb-1.5 text-xs font-semibold text-slate-500">Upcoming</p>
          <ItemList items={upcoming} showDate />
        </div>
      )}
    </Card>
  );
}

function ItemList({ items, showDate }) {
  return (
    <ul className="space-y-1.5">
      {items.map((i, n) => {
        const body = (
          <span className="flex items-start gap-2 text-xs">
            <span className={cx('mt-1 h-2 w-2 shrink-0 rounded-full', KIND[i.kind]?.dot)} />
            <span className="min-w-0">
              {showDate && <span className="mr-1 font-medium text-slate-500">{new Date(i.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}</span>}
              <span className="text-slate-700">{i.title}</span>
            </span>
          </span>
        );
        return <li key={`${i.title}-${n}`}>{i.link ? <Link to={i.link} className="block rounded-md hover:bg-white/70">{body}</Link> : body}</li>;
      })}
    </ul>
  );
}

export function ImportantLinks() {
  const links = useMaster('IMPORTANT_LINK');
  if (!links.length) return null;
  return (
    <Card title={<span className="inline-flex items-center gap-2"><Link2 className="h-4 w-4" />Important links</span>} bodyClass="p-3">
      <ul className="space-y-1">
        {links.filter((l) => l.meta?.url).map((l) => (
          <li key={l.id}>
            <a href={l.meta.url} target="_blank" rel="noreferrer" className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-sm text-brand-700 transition hover:bg-white/70">
              {l.label}<ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            </a>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export default function PortalSidebar() {
  return (
    <aside className="space-y-6">
      <JournalCalendar />
      <ImportantLinks />
    </aside>
  );
}
