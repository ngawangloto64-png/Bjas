// Editorial Team – "3D flip cards": CMS intro, the Editor-in-Chief in a spotlight card, and Editorial
// Board members as cards that flip in 3D (hover, keyboard focus or the flip button) to reveal details.
import { useState } from 'react';
import { Building2, Crown, Globe2, MapPin, RotateCw, Users } from 'lucide-react';
import { useApi } from '../../lib/hooks';
import { publicImage } from '../../lib/api';
import { Empty, ErrorBox, Spinner, cx } from '../../components/ui';
import Tilt from '../../components/Tilt';
import { CmsContent } from './CmsPage';
import { useSite } from '../../lib/site';

const initials = (n = '') => n.split(/\s+/).filter((w) => w && !/^(dr|prof|dasho)\.?$/i.test(w)).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const CATEGORY_LABEL = { EDITOR_IN_CHIEF: 'Editor-in-Chief', EDITORIAL_BOARD: 'Editorial Board Member', ADVISORY_BOARD: 'Advisory Board Member' };
const roleOf = (p) => p.position || CATEGORY_LABEL[p.category] || 'Editorial Board Member';
const GRADS = ['from-[#2e75b6] to-[#6d5dfc]', 'from-[#e8912d] to-[#c2603e]', 'from-[#3a9d6a] to-[#1f4e79]', 'from-[#8064a2] to-[#c026d3]', 'from-[#0ea5e9] to-[#1f4e79]'];

function Avatar({ p, size = 'h-20 w-20', grad }) {
  return p.image
    ? <img src={publicImage(p.image)} alt="" className={cx(size, 'rounded-full object-cover ring-4 ring-white/80 shadow-xl')} />
    : <span data-keep-light className={cx(size, 'flex items-center justify-center rounded-full bg-gradient-to-br text-2xl font-bold text-white ring-4 ring-white/80 shadow-xl', grad)}>{initials(p.name)}</span>;
}

function Spotlight({ p }) {
  return (
    <Tilt max={6} className="relative overflow-hidden rounded-[32px]" data-keep-light>
      <div className="relative isolate bg-[#07111f] px-6 py-8 text-white sm:px-10 sm:py-10">
        {/* spotlight beam */}
        <div className="pointer-events-none absolute -top-24 left-1/2 -z-10 h-[420px] w-[420px] -translate-x-1/2 rounded-full bg-[radial-gradient(circle,rgba(245,176,65,0.35),transparent_65%)]" />
        <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(70%_60%_at_100%_100%,rgba(109,93,252,0.35),transparent_60%)]" />
        <div className="flex flex-col items-center gap-6 text-center sm:flex-row sm:text-left [transform:translateZ(30px)]">
          <div className="relative shrink-0">
            <Avatar p={p} size="h-28 w-28" grad="from-[#f5b041] to-[#e8794f]" />
            <span className="absolute -right-1 -top-1 flex h-9 w-9 items-center justify-center rounded-full bg-[#f5b041] text-[#10283f] shadow-lg ring-4 ring-[#07111f]"><Crown className="h-4 w-4" /></span>
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.25em] text-[#f5b041]">{p.position || 'Editor-in-Chief'}</p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">{p.name}</h2>
            {p.designation && <p className="mt-1 text-white/80">{p.designation}</p>}
            <div className="mt-3 flex flex-wrap justify-center gap-2 text-xs sm:justify-start">
              {p.affiliation && <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 backdrop-blur"><Building2 className="h-3.5 w-3.5" />{p.affiliation}</span>}
              {p.country && <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 backdrop-blur"><MapPin className="h-3.5 w-3.5" />{p.country}</span>}
            </div>
            {p.bio && <p className="mt-4 max-w-2xl whitespace-pre-line text-sm leading-relaxed text-white/75">{p.bio}</p>}
          </div>
        </div>
      </div>
    </Tilt>
  );
}

function FlipCard({ p, index }) {
  const [flipped, setFlipped] = useState(false);
  const grad = GRADS[index % GRADS.length];
  const role = roleOf(p);
  return (
    <li className="group h-64 [perspective:1100px]"
      onMouseEnter={() => setFlipped(true)} onMouseLeave={() => setFlipped(false)}
      onFocus={() => setFlipped(true)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setFlipped(false); }}>
      <div className={cx('relative h-full w-full transition-transform duration-700 [transform-style:preserve-3d] motion-reduce:transition-none', flipped && '[transform:rotateY(180deg)]')}>
        {/* front */}
        <div className="glass absolute inset-0 flex flex-col items-center justify-center rounded-[28px] p-5 text-center [backface-visibility:hidden]">
          <Avatar p={p} grad={grad} />
          <p className="mt-4 text-lg font-semibold leading-tight text-slate-900">{p.name}</p>
          <p className="mt-1 text-xs font-medium uppercase tracking-wide text-slate-500">{role}</p>
          <button type="button" onClick={() => setFlipped((f) => !f)} aria-pressed={flipped} aria-label={`Show details for ${p.name}`}
            className="mt-4 inline-flex items-center gap-1 rounded-full bg-white/70 px-3 py-1 text-xs font-medium text-slate-600 ring-1 ring-slate-900/5 transition hover:bg-white/90">
            <RotateCw className="h-3 w-3" /> Details
          </button>
        </div>
        {/* back */}
        <div data-keep-light className={cx('absolute inset-0 flex flex-col justify-between overflow-hidden rounded-[28px] bg-gradient-to-br p-6 text-white shadow-xl [backface-visibility:hidden] [transform:rotateY(180deg)]', grad)}>
          <div className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-white/15 blur-2xl" />
          <div className="relative">
            <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/75">{role}</p>
            <p className="mt-1 text-lg font-bold leading-tight">{p.name}</p>
            {p.designation && <p className="mt-1 text-sm text-white/85">{p.designation}</p>}
            {p.bio && <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-white/80">{p.bio}</p>}
          </div>
          <ul className="relative space-y-2 text-sm">
            {p.affiliation && <li className="flex items-start gap-2"><Building2 className="mt-0.5 h-4 w-4 shrink-0" /><span>{p.affiliation}</span></li>}
            {p.country && <li className="flex items-center gap-2"><Globe2 className="h-4 w-4 shrink-0" />{p.country}</li>}
          </ul>
          <button type="button" onClick={() => setFlipped(false)} aria-label={`Hide details for ${p.name}`}
            className="relative self-start rounded-full bg-white/20 px-3 py-1 text-xs font-medium ring-1 ring-white/30 transition hover:bg-white/30">
            <RotateCw className="mr-1 inline h-3 w-3" /> Back
          </button>
        </div>
      </div>
    </li>
  );
}

export default function EditorialTeam() {
  const page = useApi('/public/pages/editorial-team');
  const team = useApi('/public/editorial-team');
  const { shortName } = useSite();
  if (team.loading) return <Spinner />;
  if (team.error) return <ErrorBox error={team.error} />;
  const eic = team.data.filter((p) => p.category === 'EDITOR_IN_CHIEF');
  const board = team.data.filter((p) => p.category === 'EDITORIAL_BOARD');
  const advisors = team.data.filter((p) => p.category === 'ADVISORY_BOARD');
  return (
    <div className="space-y-8">
      <header className="relative overflow-hidden rounded-[30px] glass px-6 py-8 sm:px-10">
        <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-[radial-gradient(circle,rgba(46,117,182,0.35),transparent_65%)]" />
        <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.22em] text-brand-600"><Users className="h-4 w-4" /> The people behind {shortName}</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">{page.data?.title || 'Editorial Team'}</h1>
        {page.data?.content && <div className="mt-4 max-w-3xl"><CmsContent content={page.data.content} /></div>}
        <div className="mt-5 flex flex-wrap gap-2 text-xs font-medium">
          <span className="rounded-full bg-white/60 px-3 py-1 text-slate-700 ring-1 ring-slate-900/5">{eic.length} Editor-in-Chief</span>
          <span className="rounded-full bg-white/60 px-3 py-1 text-slate-700 ring-1 ring-slate-900/5">{board.length} Editorial Board member{board.length === 1 ? '' : 's'}</span>
          {advisors.length > 0 && <span className="rounded-full bg-white/60 px-3 py-1 text-slate-700 ring-1 ring-slate-900/5">{advisors.length} Advisory Board member{advisors.length === 1 ? '' : 's'}</span>}
        </div>
      </header>

      <section aria-labelledby="eic-h" className="space-y-4">
        <h2 id="eic-h" className="sr-only">Editor-in-Chief</h2>
        {eic.length ? eic.map((p) => <Spotlight key={p.id} p={p} />) : <Empty title="Editor-in-Chief not listed" />}
      </section>

      <section aria-labelledby="board-h">
        <div className="mb-4 flex items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-saffron-500">Editorial Board</p>
            <h2 id="board-h" className="text-2xl font-bold tracking-tight text-slate-900">Board members</h2>
          </div>
          <p className="hidden text-xs text-slate-500 sm:block">Hover or focus a card to see details</p>
        </div>
        {board.length
          ? <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{board.map((p, i) => <FlipCard key={p.id} p={p} index={i} />)}</ul>
          : <Empty title="No board members listed" />}
      </section>

      {advisors.length > 0 && (
        <section aria-labelledby="adv-h">
          <div className="mb-4">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-saffron-500">Advisory Board</p>
            <h2 id="adv-h" className="text-2xl font-bold tracking-tight text-slate-900">Advisors</h2>
          </div>
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{advisors.map((p, i) => <FlipCard key={p.id} p={p} index={i + 2} />)}</ul>
        </section>
      )}
    </div>
  );
}
