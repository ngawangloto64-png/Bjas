// CMS pages ("editorial magazine" design): slug-specific glass banner, drop-cap intro, sections as
// glass panels with an "On this page" contents row, plus page-specific extras:
//   submissions → submission-journey stepper · contact → 3D contact cards + address postcard
//   aim-and-scope → subject-area chips (CATEGORY master)
// Content conventions (unchanged): "## Heading" starts a section; e-mails, phones and URLs become links.
import { Fragment } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowRight, BookMarked, CheckCircle2, Compass, Feather, FileText, Mail, MapPin, PenLine, Phone, Quote, Search as SearchIcon,
  Send, ShieldCheck, Sparkles, Upload, UserRound, Users,
} from 'lucide-react';
import { useApi, useMaster } from '../../lib/hooks';
import { useSite } from '../../lib/site';
import { fmtDate } from '../../lib/format';
import { ErrorBox, Spinner, cx } from '../../components/ui';
import Tilt from '../../components/Tilt';

const TOKEN = /([\w.+-]+@[\w-]+\.[\w.-]+)|(https?:\/\/[^\s]+)|(\+?\d[\d\s-]{6,}\d)/g;

function Linkify({ text }) {
  const out = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const [v, email, url, phone] = m;
    if (email) out.push(<a key={m.index} href={`mailto:${email}`} className="inline-flex items-center gap-1 break-all text-brand-600 hover:underline"><Mail className="h-3.5 w-3.5 shrink-0" />{email}</a>);
    else if (url) out.push(<a key={m.index} href={url} target="_blank" rel="noreferrer" className="break-all text-brand-600 hover:underline">{url}</a>);
    else if (phone) out.push(<a key={m.index} href={`tel:${phone.replace(/[^\d+]/g, '')}`} className="inline-flex items-center gap-1 text-brand-600 hover:underline"><Phone className="h-3.5 w-3.5 shrink-0" />{phone.trim()}</a>);
    else out.push(v);
    last = m.index + v.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function Lines({ text }) {
  const lines = text.split('\n');
  return lines.map((l, i) => {
    // "Label: value" lines get a bold label, like the old contact page
    const kv = /^([A-Za-z][\w /&-]{1,24}):\s+(.+)$/.exec(l);
    return (
      <Fragment key={i}>
        {kv ? <><span className="font-medium text-slate-800">{kv[1]}:</span> <Linkify text={kv[2]} /></> : <Linkify text={l} />}
        {i < lines.length - 1 && <br />}
      </Fragment>
    );
  });
}

function parse(content) {
  const parts = String(content || '').split(/^##\s+/m);
  return {
    intro: parts[0].trim(),
    sections: parts.slice(1).map((p) => { const [h, ...rest] = p.split('\n'); return { heading: h.trim(), body: rest.join('\n').trim() }; }),
  };
}
const anchor = (h) => `sec-${String(h).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')}`;
const dropCap = 'first-letter:float-left first-letter:mr-2 first-letter:mt-1 first-letter:font-serif first-letter:text-6xl first-letter:font-bold first-letter:leading-[0.8] first-letter:text-brand-600 dark:first-letter:text-[#8ec2f5]';

/**
 * Generic CMS renderer (also used by the Editorial Team page).
 * columns – sections side by side; glass – sections as glass panels; dropcap – drop cap on the first paragraph.
 */
export function CmsContent({ content, columns = false, glass = false, dropcap = false }) {
  const { intro, sections } = parse(content);
  return (
    <div className="space-y-6 leading-relaxed text-slate-700">
      {intro && (
        <div className="space-y-3 text-[15px] sm:text-base">
          {intro.split(/\n{2,}/).map((p, i) => <p key={i} className={cx(dropcap && i === 0 && dropCap)}><Lines text={p} /></p>)}
        </div>
      )}
      {sections.length > 0 && (
        <div className={columns ? 'grid gap-4 sm:grid-cols-2' : 'space-y-5'}>
          {sections.map((s, n) => (
            <section key={s.heading} id={anchor(s.heading)} className={cx('scroll-mt-28', (columns || glass) && 'glass rounded-3xl p-5 sm:p-6')}>
              <h2 className="mb-2 flex items-center gap-2.5 text-lg font-semibold text-slate-900">
                {glass && <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-50 font-mono text-xs font-bold text-brand-600 ring-1 ring-brand-200">{String(n + 1).padStart(2, '0')}</span>}
                {s.heading}
              </h2>
              {s.body.split(/\n{2,}/).map((p, i) => <p key={i} className="mb-2 last:mb-0"><Lines text={p} /></p>)}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

// ── banners: each known page gets its own gradient, icon and motif ───────────
const BANNERS = {
  'aim-and-scope': { kicker: 'About the journal', icon: Compass, grad: 'from-[#0f766e] via-[#1f8a70] to-[#1f4e79]', glow: 'bg-emerald-300/40', motif: 'rings' },
  submissions: { kicker: 'For authors', icon: Send, grad: 'from-[#f39a6d] via-[#e8794f] to-[#b9472c]', glow: 'bg-amber-200/40', motif: 'path' },
  contact: { kicker: 'Get in touch', icon: Mail, grad: 'from-[#5b4bd6] via-[#4a63d8] to-[#1f4e79]', glow: 'bg-indigo-300/40', motif: 'mountains' },
  forward: { kicker: 'From the editor', icon: Feather, grad: 'from-[#9f3a55] via-[#c2603e] to-[#d99a3c]', glow: 'bg-rose-200/40', motif: 'quote' },
  'editorial-team': { kicker: 'The people behind BJAS', icon: Users, grad: 'from-[#10283f] via-[#1f4e79] to-[#2e75b6]', glow: 'bg-sky-300/40', motif: 'rings' },
};
const DEFAULT_BANNER = { kicker: null, icon: FileText, grad: 'from-[#10283f] via-[#1f4e79] to-[#2e75b6]', glow: 'bg-sky-300/40', motif: 'rings' };

function Motif({ kind }) {
  if (kind === 'rings') return (
    <svg viewBox="0 0 200 200" className="absolute -right-10 -top-16 h-72 w-72 opacity-30 motion-safe:animate-[spin_60s_linear_infinite]" aria-hidden="true">
      {[90, 70, 50, 30].map((r) => <circle key={r} cx="100" cy="100" r={r} fill="none" stroke="white" strokeWidth="1" strokeDasharray={r % 20 ? '2 6' : '0'} />)}
    </svg>
  );
  if (kind === 'path') return (
    <svg viewBox="0 0 300 120" className="absolute -right-4 bottom-2 h-32 w-80 opacity-40" aria-hidden="true">
      <path d="M5 100 C 80 100, 90 30, 160 40 S 250 90, 290 15" fill="none" stroke="white" strokeWidth="2" strokeDasharray="4 8" strokeLinecap="round" />
      <path d="M283 10 l12 -4 -6 12 -2 -5 z" fill="white" />
      {[[5, 100], [160, 40]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="4" fill="white" />)}
    </svg>
  );
  if (kind === 'mountains') return (
    <svg viewBox="0 0 300 100" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-24 w-full opacity-35" aria-hidden="true">
      <path d="M0 100 L40 55 L70 75 L120 25 L160 70 L200 40 L240 72 L300 35 L300 100 Z" fill="white" />
    </svg>
  );
  return <Quote className="absolute -right-2 -top-4 h-48 w-48 rotate-12 text-white/15" aria-hidden="true" />;
}

function Banner({ slug, title, updatedAt, children }) {
  const { journalName } = useSite();
  const b = BANNERS[slug] || DEFAULT_BANNER;
  const Icon = b.icon;
  return (
    <section data-keep-light className={cx('relative isolate overflow-hidden rounded-[30px] bg-gradient-to-br px-6 py-9 text-white shadow-[0_30px_70px_-30px_rgba(16,40,63,0.75)] ring-1 ring-white/20 sm:px-10 sm:py-12', b.grad)}>
      <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(90%_70%_at_0%_0%,rgba(255,255,255,0.28),transparent_55%)]" />
      <div className={cx('pointer-events-none absolute -bottom-16 left-1/3 -z-10 h-56 w-56 rounded-full blur-3xl', b.glow)} />
      <Motif kind={b.motif} />
      <div className="relative flex items-start gap-4">
        <Tilt max={14} glare={false} className="hidden shrink-0 sm:block">
          <span className="flex h-16 w-16 items-center justify-center rounded-2xl border border-white/30 bg-white/15 shadow-[0_12px_30px_-10px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.4)] backdrop-blur-xl [transform:translateZ(30px)]">
            <Icon className="h-7 w-7" />
          </span>
        </Tilt>
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-white/75">{b.kicker || journalName}</p>
          <h1 className="mt-1 text-3xl font-bold leading-tight tracking-tight sm:text-4xl">{title}</h1>
          {updatedAt && <p className="mt-2 text-xs text-white/70">Last updated {fmtDate(updatedAt)}</p>}
          {children}
        </div>
      </div>
    </section>
  );
}

function Contents({ sections }) {
  if (sections.length < 2) return null;
  return (
    <nav aria-label="On this page" className="glass flex flex-wrap items-center gap-2 rounded-2xl px-4 py-3">
      <span className="mr-1 text-xs font-semibold uppercase tracking-wide text-slate-500">On this page</span>
      {sections.map((s, i) => (
        <a key={s.heading} href={`#${anchor(s.heading)}`} className="rounded-full bg-white/60 px-3 py-1 text-xs font-medium text-slate-700 ring-1 ring-slate-900/5 transition hover:-translate-y-0.5 hover:bg-white/80">
          <span className="mr-1 font-mono text-slate-400">{String(i + 1).padStart(2, '0')}</span>{s.heading}
        </a>
      ))}
    </nav>
  );
}

// ── submissions: journey stepper (mirrors the real manuscript workflow) ─────
const JOURNEY = [
  [Upload, 'Upload manuscript', 'Submit online – verify by email or Bhutan NDI'],
  [Sparkles, 'Initial screening', 'Editor-in-Chief checks scope and guidelines'],
  [ShieldCheck, 'Double-blind review', 'At least two independent reviewers'],
  [PenLine, 'Revision', 'Respond to each reviewer comment'],
  [BookMarked, 'Copy editing', 'Proof-reading and final edits'],
  [CheckCircle2, 'Publication', 'Open access in the current issue'],
];
// Prayer-flag (lungta) string: traditional colour order blue · white · red · green · yellow, repeating.
// Only the step icon and text are printed – no mantras or sacred symbols – out of respect for the real flags.
const LUNGTA = [
  { bg: '#2563b8', ink: '#ffffff', hem: '#1a4a8c' }, // blue – sky / space
  { bg: '#f4f0e4', ink: '#1f2937', hem: '#d9d2bf' }, // white – air / wind
  { bg: '#c8332b', ink: '#ffffff', hem: '#9c241e' }, // red – fire
  { bg: '#2e8b4e', ink: '#ffffff', hem: '#216b3b' }, // green – water
  { bg: '#e9b923', ink: '#1f2937', hem: '#c4991a' }, // yellow – earth
];
const SAG = 34; // px the rope droops at its middle

function PrayerFlag({ step, index, number }) {
  const [Icon, title, text] = step;
  const c = LUNGTA[index % LUNGTA.length];
  return (
    <div className="flex flex-col items-center">
      {/* swinging part: tie loops + cloth, rotating from the rope */}
      <div className="origin-top motion-safe:animate-[bjas-sway_4.5s_ease-in-out_infinite]" style={{ animationDelay: `${-index * 0.7}s` }}>
        <div className="mx-auto flex w-[78%] justify-between" aria-hidden="true">
          <span className="h-2.5 w-1 rounded-b-full bg-[#b98a2e]" /><span className="h-2.5 w-1 rounded-b-full bg-[#b98a2e]" />
        </div>
        <div data-keep-light className="relative w-[94px] overflow-hidden shadow-[0_14px_22px_-12px_rgba(0,0,0,0.55)] sm:w-[120px] lg:w-[128px]"
          style={{ backgroundColor: c.bg, color: c.ink, clipPath: 'polygon(0 0,100% 0,100% 94%,94% 100%,86% 95%,77% 100%,68% 96%,58% 100%,49% 95%,40% 100%,31% 96%,22% 100%,13% 95%,5% 100%,0 95%)' }}>
          {/* hem sleeve the rope runs through */}
          <div className="h-3" style={{ backgroundColor: c.hem }} />
          {/* woven cloth texture + soft light fold */}
          <div className="pointer-events-none absolute inset-0 opacity-25 [background-image:repeating-linear-gradient(0deg,rgba(0,0,0,0.18)_0_1px,transparent_1px_3px),repeating-linear-gradient(90deg,rgba(255,255,255,0.18)_0_1px,transparent_1px_4px)]" />
          <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(100deg,rgba(255,255,255,0.22),transparent_40%,rgba(0,0,0,0.12)_75%,transparent)]" />
          <div className="relative flex flex-col items-center px-2 pb-5 pt-3 text-center">
            <span className="text-[11px] font-bold tracking-widest opacity-80">{String(number).padStart(2, '0')}</span>
            <span className="mt-1.5 flex h-9 w-9 sm:h-11 sm:w-11 items-center justify-center rounded-full border-2" style={{ borderColor: c.ink, opacity: 0.95 }}>
              <Icon className="h-5 w-5" />
            </span>
            <span className="mt-2 text-[12px] font-semibold leading-tight sm:text-[13px]">{title}</span>
          </div>
        </div>
      </div>
      <p className="mt-3 max-w-[104px] text-center text-[11px] sm:max-w-[140px] sm:text-xs leading-snug text-slate-500">{text}</p>
    </div>
  );
}

// a rope with flags hanging along a quadratic sag; each flag sits on the curve
function FlagString({ steps, startIndex = 0 }) {
  const n = steps.length;
  const ropeTop = 10;
  return (
    <div className="relative">
      <svg viewBox={`0 0 100 ${ropeTop + SAG + 6}`} preserveAspectRatio="none" className="absolute inset-x-0 top-0 w-full" style={{ height: ropeTop + SAG + 6 }} aria-hidden="true">
        {/* rope: two strands for a twisted-cord look */}
        <path d={`M0 ${ropeTop} Q50 ${ropeTop + 2 * SAG} 100 ${ropeTop}`} fill="none" stroke="#a87a26" strokeWidth="3" vectorEffect="non-scaling-stroke" strokeLinecap="round" />
        <path d={`M0 ${ropeTop} Q50 ${ropeTop + 2 * SAG} 100 ${ropeTop}`} fill="none" stroke="#e3b85c" strokeWidth="1.2" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
      </svg>
      <ol className="relative flex justify-around">
        {steps.map((step, i) => {
          const t = (i + 0.5) / n;
          const y = ropeTop + 4 * SAG * t * (1 - t); // point on the quadratic curve
          return (
            <li key={step[1]} style={{ marginTop: y - 2 }}>
              <PrayerFlag step={step} index={startIndex + i} number={startIndex + i + 1} />
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function SubmissionJourney() {
  return (
    <section className="glass overflow-hidden rounded-[30px] p-6 sm:p-8">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-saffron-500">How it works</p>
      <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">Your manuscript's journey</h2>
      <p className="mt-1 text-sm text-slate-500">Six steps from upload to publication – carried along like prayer flags in the wind.</p>
      {/* desktop: one string of six flags */}
      <div className="mt-6 hidden md:block"><FlagString steps={JOURNEY} /></div>
      {/* phones: two strings of three */}
      <div className="mt-6 space-y-6 md:hidden">
        <FlagString steps={JOURNEY.slice(0, 3)} />
        <FlagString steps={JOURNEY.slice(3)} startIndex={3} />
      </div>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link to="/submit" className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-b from-[#f7b24f] to-[#e8912d] px-5 py-3 font-semibold text-white shadow-[0_5px_0_#a85f12,0_12px_26px_-8px_rgba(232,145,45,0.8)] transition-all hover:-translate-y-0.5 active:translate-y-[5px] active:shadow-none">
          <Upload className="h-5 w-5" /> Upload manuscript
        </Link>
        <Link to="/track" className="glass inline-flex items-center gap-2 rounded-2xl px-5 py-3 text-sm font-medium text-slate-700 transition hover:-translate-y-0.5">
          <SearchIcon className="h-4 w-4" /> Track a submission
        </Link>
      </div>
    </section>
  );
}

// ── contact: postcard + 3D people cards ─────────────────────────────────────
const EMAIL_RE = /[\w.+-]+@[\w-]+\.[\w.-]+/;
const PHONE_RE = /\+?\d[\d\s-]{6,}\d/;
function personFrom(s) {
  const lines = s.body.split('\n').map((l) => l.trim()).filter(Boolean);
  const email = lines.map((l) => EMAIL_RE.exec(l)?.[0]).find(Boolean);
  const phone = lines.filter((l) => !EMAIL_RE.test(l)).map((l) => PHONE_RE.exec(l)?.[0]).find(Boolean);
  const plain = lines.filter((l) => !EMAIL_RE.test(l) && !PHONE_RE.test(l) && !/^[A-Za-z ]{1,20}:/.test(l));
  return { role: s.heading, name: plain[0] || s.heading, details: plain.slice(1), email, phone: phone?.trim() };
}
const initials = (n = '') => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

function Postcard({ intro }) {
  const lines = intro.split('\n').map((l) => l.trim()).filter(Boolean);
  return (
    <section className="glass relative overflow-hidden rounded-[30px] p-6 sm:p-8">
      {/* stylised Bumthang valley */}
      <svg viewBox="0 0 400 120" preserveAspectRatio="none" className="pointer-events-none absolute inset-x-0 bottom-0 h-28 w-full" aria-hidden="true">
        <path d="M0 120 L0 70 L60 35 L95 58 L150 18 L205 62 L250 40 L300 66 L350 30 L400 55 L400 120 Z" className="fill-brand-200/40" />
        <path d="M150 18 L165 32 L172 28 L190 50 L162 38 Z M350 30 L362 42 L368 38 L382 50 L358 44 Z" fill="white" opacity="0.7" />
        <path d="M0 120 L0 92 L80 76 L160 96 L240 80 L320 98 L400 84 L400 120 Z" className="fill-emerald-300/30" />
      </svg>
      <div className="relative flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-brand-600"><MapPin className="h-4 w-4" /> Postal address</p>
          <address className="mt-3 space-y-0.5 not-italic text-slate-700">
            {lines.map((l, i) => <p key={i} className={cx(i === 0 && 'text-lg font-semibold text-slate-900')}><Lines text={l} /></p>)}
          </address>
        </div>
        {/* stamp */}
        <div className="hidden shrink-0 rotate-6 rounded-md border-2 border-dashed border-brand-200 bg-white/60 p-2 text-center sm:block">
          <div className="flex h-20 w-16 flex-col items-center justify-center rounded bg-gradient-to-b from-[#2e75b6] to-[#10283f] text-white" data-keep-light>
            <span className="text-[9px] font-semibold tracking-widest">BHUTAN</span>
            <span className="text-lg font-bold">BJAS</span>
            <span className="text-[9px]">NLRC</span>
          </div>
        </div>
      </div>
      <div className="h-16" />
    </section>
  );
}

function PersonCard({ p, accent }) {
  return (
    <Tilt max={10} className="glass rounded-[28px]">
      <div className="p-6 [transform:translateZ(28px)]">
        <div className="flex items-center gap-4">
          <span data-keep-light className={cx('flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br text-lg font-bold text-white shadow-lg', accent)}>{initials(p.name) || <UserRound className="h-6 w-6" />}</span>
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{p.role}</p>
            <p className="truncate text-lg font-semibold text-slate-900">{p.name}</p>
            {p.details.map((d) => <p key={d} className="text-sm text-slate-500">{d}</p>)}
          </div>
        </div>
        <div className="mt-5 grid gap-2">
          {p.phone && <a href={`tel:${p.phone.replace(/[^\d+]/g, '')}`} className="flex items-center justify-center gap-2 rounded-xl bg-white/70 px-3 py-2.5 text-sm font-medium text-slate-700 ring-1 ring-slate-900/5 transition hover:-translate-y-0.5 hover:bg-white/90"><Phone className="h-4 w-4 text-emerald-600" /> {p.phone}</a>}
          {p.email && <a href={`mailto:${p.email}`} className="flex min-w-0 items-center justify-center gap-2 rounded-xl bg-white/70 px-3 py-2.5 text-sm font-medium text-slate-700 ring-1 ring-slate-900/5 transition hover:-translate-y-0.5 hover:bg-white/90"><Mail className="h-4 w-4 shrink-0 text-brand-600" /><span className="truncate">{p.email}</span></a>}
        </div>
      </div>
    </Tilt>
  );
}

function ContactPage({ content }) {
  const { intro, sections } = parse(content);
  const accents = ['from-[#5b4bd6] to-[#2e75b6]', 'from-[#e8912d] to-[#c2603e]', 'from-[#3a9d6a] to-[#1f4e79]'];
  return (
    <div className="space-y-6">
      {intro && <Postcard intro={intro} />}
      {sections.length > 0 && (
        <div className="grid gap-5 md:grid-cols-2">
          {sections.map((s, i) => <PersonCard key={s.heading} p={personFrom(s)} accent={accents[i % accents.length]} />)}
        </div>
      )}
    </div>
  );
}

// ── aim & scope: subject areas from the CATEGORY master ─────────────────────
function SubjectAreas() {
  const cats = useMaster('CATEGORY');
  if (!cats.length) return null;
  const tints = ['from-emerald-500/15 to-teal-500/10 text-emerald-700', 'from-sky-500/15 to-indigo-500/10 text-sky-700', 'from-amber-500/15 to-orange-500/10 text-amber-700', 'from-violet-500/15 to-fuchsia-500/10 text-violet-700'];
  return (
    <section className="glass rounded-[30px] p-6 sm:p-8">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-600">Subject areas</p>
      <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">What we publish</h2>
      <div className="mt-5 flex flex-wrap gap-2.5">
        {cats.map((c, i) => (
          <Link key={c.id} to={`/search?categoryId=${c.id}`}
            className={cx('rounded-2xl bg-gradient-to-br px-4 py-2 text-sm font-semibold ring-1 ring-slate-900/5 transition hover:-translate-y-1 hover:shadow-lg', tints[i % tints.length])}>
            {c.label}
          </Link>
        ))}
      </div>
    </section>
  );
}

export default function CmsPage() {
  const { slug } = useParams();
  const { data, error, loading } = useApi(`/public/pages/${slug}`, null, [slug]);
  if (loading) return <Spinner />;
  if (error) return <ErrorBox error={error.status === 404 ? new Error('This page is not available.') : error} />;
  const { sections } = parse(data.content);
  const isContact = slug === 'contact';
  return (
    <div className="space-y-6">
      <Banner slug={slug} title={data.title} updatedAt={data.updatedAt} />
      {isContact ? <ContactPage content={data.content} /> : (
        <>
          <Contents sections={sections} />
          <article className={cx('glass rounded-[30px] p-6 sm:p-9', slug === 'forward' && 'relative overflow-hidden')}>
            {slug === 'forward' && <Quote className="pointer-events-none absolute right-6 top-6 h-16 w-16 text-brand-100" aria-hidden="true" />}
            <div className="max-w-3xl"><CmsContent content={data.content} glass={sections.length > 0} dropcap /></div>
          </article>
          {slug === 'aim-and-scope' && <SubjectAreas />}
          {slug === 'submissions' && <SubmissionJourney />}
        </>
      )}
    </div>
  );
}
