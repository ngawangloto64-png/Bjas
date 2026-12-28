import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  BarChart3, CalendarDays, ChevronDown, Compass, FileText, Home, Library, LogIn, Mail, Megaphone, Menu, ScrollText,
  Search, Upload, UserPlus, Users, LayoutDashboard, X,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { cx } from '../components/ui';
import PortalSidebar from '../components/PortalSidebar';
import ThemeToggle from '../components/ThemeToggle';
import { useSite } from '../lib/site';

const NAV = [
  ['/', 'Current Issue', Home], ['/archive', 'Archive', Library], ['/search', 'Search', Search], ['/announcements', 'Announcements', Megaphone],
  ['/page/aim-and-scope', 'Aim & Scope', Compass], ['/page/submissions', 'Submissions', FileText], ['/editorial-team', 'Editorial Team', Users],
  ['/abstracts', 'Accepted Abstracts', ScrollText], ['/statistics', 'Statistics', BarChart3], ['/page/contact', 'Contact', Mail],
];
// pages without the calendar / links sidebar
const BARE = ['/', '/submit', '/login', '/register', '/forgot-password'];

// Phones & tablets: bottom tab bar (Home, Archive, raised Upload, Search, Menu)
function BottomNav({ onMenu, menuOpen }) {
  const tab = ({ isActive }) => cx('flex flex-col items-center gap-0.5 rounded-2xl px-1 py-1.5 text-[10px] font-medium transition', isActive ? 'bg-[#ffffff] text-[#10283f] shadow-[0_6px_14px_-6px_rgba(15,23,42,0.4)]' : 'text-slate-500');
  return (
    <nav aria-label="Quick navigation" className="glass-strong fixed inset-x-3 bottom-3 z-30 rounded-[26px] p-1.5 shadow-[0_18px_40px_-12px_rgba(15,23,42,0.45)] lg:hidden" style={{ marginBottom: 'env(safe-area-inset-bottom)' }}>
      <ul className="grid grid-cols-5 items-end">
        <li><NavLink to="/" end className={tab}><Home className="h-5 w-5" />Home</NavLink></li>
        <li><NavLink to="/archive" className={tab}><Library className="h-5 w-5" />Archive</NavLink></li>
        <li className="flex justify-center">
          <Link to="/submit" aria-label="Upload manuscript"
            className="-mt-7 flex h-14 w-14 flex-col items-center justify-center rounded-full bg-gradient-to-b from-[#f7b24f] to-[#e8912d] text-white shadow-[0_5px_0_#a85f12,0_12px_24px_-6px_rgba(232,145,45,0.8)] ring-4 ring-white/80 transition active:translate-y-[3px] active:shadow-[0_2px_0_#a85f12]">
            <Upload className="h-6 w-6" />
          </Link>
        </li>
        <li><NavLink to="/search" className={tab}><Search className="h-5 w-5" />Search</NavLink></li>
        <li>
          <button type="button" onClick={onMenu} aria-expanded={menuOpen} className={cx(tab({ isActive: menuOpen }), 'w-full')}>
            <Menu className="h-5 w-5" />Menu
          </button>
        </li>
      </ul>
    </nav>
  );
}

// Bottom sheet with every portal page as an icon tile + account actions
function MenuSheet({ onClose, user }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', k);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', k); document.body.style.overflow = prev; };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={onClose} />
      <div className="glass-strong absolute inset-x-2 bottom-2 max-h-[85vh] animate-[bjas-sheet_0.25s_ease-out] overflow-y-auto rounded-[30px] p-4" style={{ marginBottom: 'env(safe-area-inset-bottom)' }}>
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-300" aria-hidden="true" />
        <div className="mb-3 flex items-center justify-between">
          <p className="text-sm font-semibold text-slate-900">Explore the journal</p>
          <button type="button" onClick={onClose} className="rounded-full p-1.5 text-slate-500 hover:bg-white/70" aria-label="Close menu"><X className="h-5 w-5" /></button>
        </div>
        <ul className="grid grid-cols-3 gap-2">
          {NAV.map(([to, label, Icon]) => (
            <li key={to}>
              <NavLink to={to} end={to === '/'}
                className={({ isActive }) => cx('flex h-full flex-col items-center gap-1.5 rounded-2xl px-1 py-3 text-center text-[11px] font-medium leading-tight transition', isActive ? 'bg-brand-600 text-white shadow-lg shadow-brand-700/30' : 'bg-white/60 text-slate-700 ring-1 ring-slate-900/5 active:bg-white')}>
                <Icon className="h-5 w-5" />{label}
              </NavLink>
            </li>
          ))}
          <li>
            <NavLink to="/track" className={({ isActive }) => cx('flex h-full flex-col items-center gap-1.5 rounded-2xl px-1 py-3 text-center text-[11px] font-medium leading-tight transition', isActive ? 'bg-brand-600 text-white' : 'bg-white/60 text-slate-700 ring-1 ring-slate-900/5')}>
              <CalendarDays className="h-5 w-5" />Track submission
            </NavLink>
          </li>
        </ul>
        <div className="mt-4 grid gap-2 border-t border-slate-900/5 pt-4">
          {user ? (
            <Link to="/app" className="flex items-center justify-center gap-2 rounded-2xl bg-brand-600 py-3 text-sm font-semibold text-white"><LayoutDashboard className="h-4 w-4" />My workspace</Link>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <Link to="/login" className="flex items-center justify-center gap-2 rounded-2xl bg-brand-600 py-3 text-sm font-semibold text-white"><LogIn className="h-4 w-4" />Sign in</Link>
              <Link to="/register" className="flex items-center justify-center gap-2 rounded-2xl bg-white/70 py-3 text-sm font-semibold text-slate-700 ring-1 ring-slate-900/10"><UserPlus className="h-4 w-4" />Register</Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function PublicLayout() {
  const { user } = useAuth();
  const site = useSite();
  useEffect(() => { document.title = site.journalName; }, [site.journalName]);
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  // The header stays pinned while scrolling, so it shrinks once the page moves: smaller
  // banner, no tagline. Two thresholds (shrink past 80px, grow back near the top) stop
  // it flickering, because shrinking the header itself shifts the page slightly.
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    let frame = 0;
    const update = () => { frame = 0; const y = window.scrollY; setCompact((c) => (c ? y > 10 : y > 80)); };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(frame); };
  }, []);
  useEffect(() => { setOpen(false); api.post('/public/visit', { path: loc.pathname }).catch(() => {}); }, [loc.pathname]);
  const bare = BARE.includes(loc.pathname) || loc.pathname.startsWith('/submit');
  return (
    <div className="flex min-h-full flex-col">
      <div className="hidden bg-brand-900/90 text-xs text-brand-100 backdrop-blur sm:block">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-1.5">
          <span>{site.publisherLine}</span>
          <span className="hidden sm:block">{user ? <Link to="/app" className="hover:underline">My workspace →</Link> : <><Link to="/login" className="hover:underline">Sign in</Link> · <Link to="/register" className="hover:underline">Register as reviewer</Link></>}</span>
        </div>
      </div>
      <header className="glass-strong sticky top-0 z-30 rounded-none border-x-0 border-t-0">
        <div className={cx('mx-auto flex max-w-7xl items-center gap-3 px-4 transition-[padding] duration-200 motion-reduce:transition-none sm:gap-4', compact ? 'py-1.5 sm:py-2' : 'py-2.5 sm:py-3')}>
          {/* The banner is the journal's name and logo in one, so no separate title text.
              Its artwork has a white background, hence the white plate (kept white in dark mode).
              It is deliberately drawn about 35% longer than its natural shape (object-fill). */}
          <Link to="/" aria-label={site.journalName} className="block min-w-0">
            <span data-keep-light className="inline-block max-w-full overflow-hidden rounded-lg bg-white p-1 align-top shadow-sm ring-1 ring-slate-900/5 sm:rounded-xl">
              <img src={site.img('bannerImage') || '/banner.jpg'} alt={site.journalName} width="1920" height="345"
                className={cx('block max-w-full object-fill transition-[width,height] duration-200 motion-reduce:transition-none', compact ? 'h-9 w-[270px] sm:h-11 sm:w-[330px]' : 'h-11 w-[300px] sm:h-20 sm:w-[600px]')} />
            </span>
            {!compact && <p className="mt-1 text-[10px] leading-tight text-slate-500 sm:text-xs">{site.tagline}</p>}
          </Link>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <ThemeToggle />
            <Link to="/submit" className="hidden items-center gap-2 rounded-xl bg-gradient-to-b from-saffron-400 to-saffron-500 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-saffron-500/30 transition hover:brightness-105 lg:inline-flex"><Upload className="h-4 w-4" />Upload Manuscript</Link>
          </div>
        </div>
        <nav className="hidden border-t border-white/60 lg:block">
          <ul className="mx-auto flex max-w-7xl flex-wrap px-4">
            {NAV.map(([to, label]) => (
              <li key={to}><NavLink to={to} end={to === '/'} className={({ isActive }) => cx('my-1 block rounded-lg px-3 py-2 text-sm font-medium transition', isActive ? 'bg-white/80 text-brand-700 shadow-sm ring-1 ring-slate-900/5' : 'text-slate-600 hover:bg-white/50 hover:text-brand-700')}>{label}</NavLink></li>
            ))}
          </ul>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5 sm:py-8">
        {bare ? <Outlet /> : (
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <div className="min-w-0"><Outlet /></div>
            <div className="hidden lg:block"><PortalSidebar /></div>
            {/* phones/tablets: calendar & links folded away instead of repeating under every page */}
            <details className="group glass rounded-2xl lg:hidden">
              <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3.5 text-sm font-semibold text-slate-800 [&::-webkit-details-marker]:hidden">
                <CalendarDays className="h-4 w-4 text-brand-600" />Journal calendar &amp; important links
                <ChevronDown className="ml-auto h-4 w-4 text-slate-400 transition group-open:rotate-180" />
              </summary>
              <div className="px-2 pb-2"><PortalSidebar /></div>
            </details>
          </div>
        )}
      </main>
      <footer className="glass mx-4 mb-28 rounded-2xl lg:mb-4">
        <div className="mx-auto grid max-w-7xl gap-6 px-4 py-8 text-sm text-slate-600 sm:grid-cols-3">
          <div><p className="font-semibold text-slate-800">{site.journalName}</p><p className="mt-1 whitespace-pre-line">{site.footerAbout}</p></div>
          <div className="grid grid-cols-2 gap-6 sm:col-span-2">
            <div className="space-y-1"><p className="font-semibold text-slate-800">For authors</p><Link className="block hover:underline" to="/page/submissions">Author guidelines</Link><Link className="block hover:underline" to="/submit">Upload manuscript</Link><Link className="block hover:underline" to="/track">Track submission</Link></div>
            <div className="space-y-1"><p className="font-semibold text-slate-800">Journal</p><Link className="block hover:underline" to="/page/forward">Foreword</Link><Link className="block hover:underline" to="/editorial-team">Editorial team</Link><Link className="block hover:underline" to="/page/contact">Contact us</Link></div>
          </div>
        </div>
        <p className="pb-6 text-center text-xs text-slate-400">© {new Date().getFullYear()} {site.copyrightHolder}</p>
      </footer>
      <BottomNav onMenu={() => setOpen(true)} menuOpen={open} />
      {open && <MenuSheet onClose={() => setOpen(false)} user={user} />}
    </div>
  );
}
