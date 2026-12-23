import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Menu, Upload, X } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { cx } from '../components/ui';
import PortalSidebar from '../components/PortalSidebar';
import ThemeToggle from '../components/ThemeToggle';
import { useSite } from '../lib/site';

const NAV = [
  ['/', 'Current Issue'], ['/archive', 'Archive'], ['/search', 'Search'], ['/announcements', 'Announcements'],
  ['/page/aim-and-scope', 'Aim & Scope'], ['/page/submissions', 'Submissions'], ['/editorial-team', 'Editorial Team'],
  ['/abstracts', 'Accepted Abstracts'], ['/statistics', 'Statistics'], ['/page/contact', 'Contact'],
];

export default function PublicLayout() {
  const { user } = useAuth();
  const site = useSite();
  const logo = site.img('logo');
  useEffect(() => { document.title = site.journalName; }, [site.journalName]);
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => { setOpen(false); api.post('/public/visit', { path: loc.pathname }).catch(() => {}); }, [loc.pathname]);
  return (
    <div className="flex min-h-full flex-col">
      <div className="bg-brand-900/90 text-xs text-brand-100 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-1.5">
          <span>{site.publisherLine}</span>
          <span className="hidden sm:block">{user ? <Link to="/app" className="hover:underline">My workspace →</Link> : <><Link to="/login" className="hover:underline">Sign in</Link> · <Link to="/register" className="hover:underline">Register as reviewer</Link></>}</span>
        </div>
      </div>
      <header className="glass-strong sticky top-0 z-30 rounded-none border-x-0 border-t-0">
        <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-4">
          <Link to="/" className="flex items-center gap-3">
            {logo
              ? <img src={logo} alt="" className="h-12 w-12 shrink-0 rounded-2xl object-contain" />
              : <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-brand-900 text-sm font-bold text-white shadow-lg shadow-brand-700/30">{site.shortName}</div>}
            <div>
              <p className="text-lg font-semibold leading-tight text-brand-900">{site.journalName}</p>
              <p className="text-xs text-slate-500">{site.tagline}</p>
            </div>
          </Link>
          <div className="ml-auto flex items-center gap-2">
            <ThemeToggle />
            <Link to="/submit" className="hidden items-center gap-2 rounded-xl bg-gradient-to-b from-saffron-400 to-saffron-500 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-saffron-500/30 transition hover:brightness-105 sm:inline-flex"><Upload className="h-4 w-4" />Upload Manuscript</Link>
            <button className="rounded p-2 lg:hidden" onClick={() => setOpen((o) => !o)} aria-label="Menu">{open ? <X /> : <Menu />}</button>
          </div>
        </div>
        <nav className={cx('border-t border-white/60 lg:block', open ? 'block' : 'hidden')}>
          <ul className="mx-auto flex max-w-7xl flex-col px-4 lg:flex-row lg:flex-wrap">
            {NAV.map(([to, label]) => (
              <li key={to}><NavLink to={to} end={to === '/'} className={({ isActive }) => cx('my-1 block rounded-lg px-3 py-2 text-sm font-medium transition', isActive ? 'bg-white/80 text-brand-700 shadow-sm ring-1 ring-slate-900/5' : 'text-slate-600 hover:bg-white/50 hover:text-brand-700')}>{label}</NavLink></li>
            ))}
            <li className="sm:hidden"><Link to="/submit" className="block px-3 py-2.5 text-sm font-semibold text-saffron-500">Upload Manuscript</Link></li>
            <li className="sm:hidden"><Link to={user ? '/app' : '/login'} className="block px-3 py-2.5 text-sm">{user ? 'My workspace' : 'Sign in'}</Link></li>
          </ul>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8">
        {/* legacy-style sidebar (calendar + important links) on content pages; home has its own right column */}
        {loc.pathname === '/' || loc.pathname.startsWith('/submit') ? <Outlet /> : (
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <div className="min-w-0"><Outlet /></div>
            <PortalSidebar />
          </div>
        )}
      </main>
      <footer className="glass mx-4 mb-4 rounded-2xl">
        <div className="mx-auto grid max-w-7xl gap-6 px-4 py-8 text-sm text-slate-600 sm:grid-cols-3">
          <div><p className="font-semibold text-slate-800">{site.journalName}</p><p className="mt-1 whitespace-pre-line">{site.footerAbout}</p></div>
          <div className="space-y-1"><p className="font-semibold text-slate-800">For authors</p><Link className="block hover:underline" to="/page/submissions">Author guidelines</Link><Link className="block hover:underline" to="/submit">Upload manuscript</Link><Link className="block hover:underline" to="/track">Track submission</Link></div>
          <div className="space-y-1"><p className="font-semibold text-slate-800">Journal</p><Link className="block hover:underline" to="/page/forward">Foreword</Link><Link className="block hover:underline" to="/editorial-team">Editorial team</Link><Link className="block hover:underline" to="/page/contact">Contact us</Link></div>
        </div>
        <p className="pb-6 text-center text-xs text-slate-400">© {new Date().getFullYear()} {site.copyrightHolder}</p>
      </footer>
    </div>
  );
}
