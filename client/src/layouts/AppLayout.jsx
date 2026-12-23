import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell, BookOpen, ClipboardList, FileSearch, FileText, FlaskConical, Gauge, Globe, LayoutDashboard, ListChecks, LogOut, Menu, Megaphone,
  Settings, Shield, SlidersHorizontal, Timer, User, Users, Workflow, X, BarChart3, CalendarDays, Library, Stamp, ScrollText,
  ChevronLeft, ChevronRight, Palette,
} from 'lucide-react';
import { useAuth } from '../lib/auth';
import { api } from '../lib/api';
import { ROLE_LABELS, fmtDateTime } from '../lib/format';
import { Button, Modal, cx } from '../components/ui';
import ThemeToggle from '../components/ThemeToggle';

// navigation per active role (BR-6: separate views per role)
function navFor(role, can) {
  const common = [{ to: '/app', label: 'Dashboard', icon: LayoutDashboard, end: true }];
  const tail = [{ to: '/app/reports', label: 'Reports', icon: BarChart3 }];
  const byRole = {
    AUTHOR: [
      { to: '/app/manuscripts', label: 'My manuscripts', icon: FileText }, { to: '/submit', label: 'Upload manuscript', icon: BookOpen },
      { to: '/app/proposals', label: 'Research proposals', icon: FlaskConical }, { to: '/app/abstracts', label: 'Abstracts', icon: ScrollText },
    ],
    EIC: [{ to: '/app/manuscripts', label: 'Manuscripts', icon: FileText }, { to: '/app/admin/registration-requests', label: 'Registration requests', icon: Users }],
    EDITORIAL_BOARD: [{ to: '/app/manuscripts', label: 'Manuscripts', icon: FileText }],
    REVIEWER: [{ to: '/app/reviews', label: 'My reviews', icon: FileSearch }],
    COPY_EDITOR: [{ to: '/app/manuscripts', label: 'Copy editing', icon: FileText }],
    PUBLISHER: [{ to: '/app/publish', label: 'Ready to publish', icon: ListChecks }, { to: '/app/publish/volumes', label: 'Volumes & issues', icon: Library }, { to: '/app/publish/articles', label: 'Published articles', icon: BookOpen }],
    MEMBER_SECRETARY: [{ to: '/app/proposals', label: 'Research proposals', icon: FlaskConical }],
    LRAC_MEMBER_SECRETARY: [{ to: '/app/proposals', label: 'External proposals', icon: FlaskConical }],
    COMMITTEE_MEMBER: [{ to: '/app/proposals', label: 'Assigned proposals', icon: FlaskConical }],
    ABSTRACT_MANAGER: [{ to: '/app/events', label: 'Calls / events', icon: CalendarDays }, { to: '/app/abstracts', label: 'Abstracts', icon: ScrollText }],
    ABSTRACT_COMMITTEE: [{ to: '/app/abstracts', label: 'Assigned abstracts', icon: ScrollText }],
    MANAGEMENT: [{ to: '/app/manuscripts', label: 'Manuscripts', icon: FileText }, { to: '/app/proposals', label: 'Proposals', icon: FlaskConical }, { to: '/app/abstracts', label: 'Abstracts', icon: ScrollText }, { to: '/app/admin/report-schedules', label: 'Scheduled reports', icon: Timer }],
    WEB_MANAGER: [{ to: '/app/admin/cms', label: 'Website content', icon: Megaphone }],
    SYSTEM_ADMIN: [
      { to: '/app/admin/users', label: 'Users', icon: Users }, { to: '/app/admin/registration-requests', label: 'Registration requests', icon: ClipboardList },
      { to: '/app/admin/roles', label: 'Roles & permissions', icon: Shield }, { to: '/app/admin/masters', label: 'Masters', icon: SlidersHorizontal },
      { to: '/app/admin/tat', label: 'TAT, holidays & settings', icon: Timer }, { to: '/app/admin/workflows', label: 'Workflows', icon: Workflow },
      { to: '/app/admin/endorsement', label: 'Endorsement letter', icon: Stamp }, { to: '/app/admin/cms', label: 'Website content', icon: Megaphone },
      { to: '/app/admin/site-config', label: 'Site configuration', icon: Palette },
      { to: '/app/publish/volumes', label: 'Volumes & issue covers', icon: Library },
      { to: '/app/publish/articles', label: 'Published articles', icon: BookOpen },
      { to: '/app/events', label: 'Calls / events', icon: CalendarDays }, { to: '/app/manuscripts', label: 'Manuscripts', icon: FileText },
      { to: '/app/proposals', label: 'Proposals', icon: FlaskConical }, { to: '/app/abstracts', label: 'Abstracts', icon: ScrollText },
      { to: '/app/admin/report-schedules', label: 'Scheduled reports', icon: Gauge }, { to: '/app/admin/audit', label: 'Audit trail', icon: Settings },
    ],
  };
  const extra = [];
  if (role !== 'SYSTEM_ADMIN' && can('masters:read')) extra.push({ to: '/app/admin/masters', label: 'Masters', icon: SlidersHorizontal });
  return [...common, ...(byRole[role] || []), ...extra, ...tail];
}

function Notifications() {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState({ unread: 0, rows: [] });
  const ref = useRef(null);
  const nav = useNavigate();
  const load = () => api.get('/notifications').then(setData).catch(() => {});
  useEffect(() => { load(); const t = setInterval(load, 60000); return () => clearInterval(t); }, []);
  useEffect(() => {
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  const openItem = async (n) => {
    if (!n.read) await api.post('/notifications/read', { ids: [n.id] }).catch(() => {});
    setOpen(false); load();
    if (n.link) nav(n.link);
  };
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} className="relative rounded-full p-2 text-slate-500 transition hover:bg-white/70" aria-label="Notifications">
        <Bell className="h-5 w-5" />
        {data.unread > 0 && <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">{data.unread > 99 ? '99+' : data.unread}</span>}
      </button>
      {open && (
        <div className="glass-strong absolute right-0 z-30 mt-2 w-[22rem] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl">
          <div className="flex items-center justify-between border-b border-white/70 px-4 py-2.5">
            <span className="text-sm font-semibold">Notifications</span>
            <button className="text-xs text-brand-600 hover:underline" onClick={async () => { await api.post('/notifications/read', {}); load(); }}>Mark all read</button>
          </div>
          <ul className="max-h-96 divide-y divide-slate-200/60 overflow-y-auto">
            {data.rows.map((n) => (
              <li key={n.id}><button onClick={() => openItem(n)} className={cx('block w-full px-4 py-2.5 text-left transition hover:bg-white/80', !n.read && 'bg-brand-50/70')}>
                <p className="text-sm font-medium text-slate-800">{n.title}</p>
                <p className="line-clamp-2 whitespace-pre-line text-xs text-slate-500">{n.body}</p>
                <p className="mt-0.5 text-[11px] text-slate-400">{fmtDateTime(n.createdAt)}</p>
              </button></li>
            ))}
            {!data.rows.length && <li className="px-4 py-6 text-center text-sm text-slate-400">No notifications</li>}
          </ul>
        </div>
      )}
    </div>
  );
}

const RAIL_KEY = 'bjas.sidebar';
const readRail = () => { try { return localStorage.getItem(RAIL_KEY) !== 'expanded'; } catch { return true; } };

// live counters for rail badges (pending tasks, requests, reviews, unread notifications)
function useNavBadges(activeRole, pathname) {
  const [badges, setBadges] = useState({});
  useEffect(() => {
    let live = true;
    const load = () => api.get('/nav-badges').then((b) => live && setBadges(b)).catch(() => {});
    load();
    const t = setInterval(load, 60000);
    return () => { live = false; clearInterval(t); };
  }, [activeRole, pathname]);
  return badges;
}

const Badge = ({ n, className = '' }) => (n > 0 ? (
  <span className={cx('absolute flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-gradient-to-b from-[#ff6b5b] to-[#e5483a] px-1 text-[10px] font-bold text-white shadow-md shadow-red-500/30 ring-2 ring-white/80', className)}>{n > 99 ? '99+' : n}</span>
) : null);

// Slim floating icon rail (desktop): round icon buttons, raised white "active" circle,
// hover tooltips, badge counts and the user's avatar at the bottom.
function Rail({ items, badges, user, onExpand }) {
  const [tip, setTip] = useState(null); // { label, top, left } – rendered in a portal so the scrolling list can't clip it
  const show = (e, label) => { const r = e.currentTarget.getBoundingClientRect(); setTip({ label, top: r.top + r.height / 2, left: r.right + 12 }); };
  const hide = () => setTip(null);
  return (
    <nav className="glass flex h-full flex-col items-center rounded-[30px] py-3" aria-label="Main navigation">
      <button type="button" onClick={onExpand} title="Expand menu" aria-label="Expand menu"
        className="mb-2 flex h-6 w-6 items-center justify-center rounded-full bg-white/70 text-slate-500 shadow-sm ring-1 ring-slate-900/5 transition hover:scale-110 hover:text-slate-800">
        <ChevronRight className="h-3.5 w-3.5" />
      </button>
      <Link to="/" title="BJAS – public portal" className="group mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[radial-gradient(circle_at_30%_25%,#c7d2fe,#6d5dfc_45%,#1f4e79)] text-[11px] font-bold text-white shadow-lg shadow-indigo-500/40 ring-2 ring-white/70 transition hover:scale-105">
        BJAS
      </Link>
      <ul className="flex w-full flex-1 flex-col items-center gap-1.5 overflow-y-auto overflow-x-visible px-2 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {items.map(({ to, label, icon: Icon, end }) => (
          <li key={to}>
            <NavLink to={to} end={end} aria-label={label} onMouseEnter={(e) => show(e, label)} onMouseLeave={hide} onFocus={(e) => show(e, label)} onBlur={hide}
              className={({ isActive }) => cx('relative flex h-11 w-11 items-center justify-center rounded-full transition-all duration-200',
                isActive ? 'bg-[#ffffff] text-[#0f172a] shadow-[0_6px_16px_-4px_rgba(15,23,42,0.35)] ring-1 ring-slate-900/5' : 'text-slate-500 hover:bg-white/60 hover:text-slate-900')}>
              <Icon className="h-[18px] w-[18px]" />
              <Badge n={badges[to]} className="-right-1 -top-1" />
            </NavLink>
          </li>
        ))}
      </ul>
      <div className="mt-2 flex flex-col items-center gap-2 border-t border-slate-900/5 pt-3">
        <Link to="/" title="Public portal" aria-label="Public portal" className="flex h-10 w-10 items-center justify-center rounded-full text-slate-500 transition hover:bg-white/60 hover:text-slate-900"><Globe className="h-[18px] w-[18px]" /></Link>
        <Link to="/app/profile" title={`${user.name} – profile`} aria-label="My profile" className="relative block transition hover:scale-105">
          {user.image
            ? <img src={`/api/public/uploads/${user.image}`} alt="" className="h-10 w-10 rounded-full object-cover ring-2 ring-white shadow-md" />
            : <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-[#f39a6d] to-[#e3643f] text-xs font-semibold text-white ring-2 ring-white shadow-md">{user.name?.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase()}</span>}
          <Badge n={badges.unread} className="-right-1 -top-1" />
        </Link>
      </div>
      {tip && createPortal(
        <span role="tooltip" className="glass-strong pointer-events-none fixed z-[70] -translate-y-1/2 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium text-slate-800" style={{ top: tip.top, left: tip.left }}>{tip.label}</span>,
        document.body,
      )}
    </nav>
  );
}

// Phones & tablets: app-style bottom tab bar – dashboard + the role's first three pages + "More" (drawer)
function BottomBar({ items, badges, onMore, moreOpen }) {
  const tabs = items.slice(0, 4);
  const short = (l) => {
    const t = l.replace(/^(My|Published|Registration) /, '').split(/ [&(–-] /)[0].split(' / ')[0];
    return t.charAt(0).toUpperCase() + t.slice(1);
  };
  return (
    <nav aria-label="Quick navigation" className="glass-strong fixed inset-x-3 bottom-3 z-30 rounded-[26px] px-1.5 py-1.5 shadow-[0_18px_40px_-12px_rgba(15,23,42,0.45)] lg:hidden" style={{ marginBottom: 'env(safe-area-inset-bottom)' }}>
      <ul className="grid grid-cols-5">
        {tabs.map(({ to, label, icon: Icon, end }) => (
          <li key={to}>
            <NavLink to={to} end={end ?? to === '/app'}
              className={({ isActive }) => cx('relative flex flex-col items-center gap-0.5 rounded-2xl px-1 py-1.5 text-[10px] font-medium transition', isActive ? 'bg-[#ffffff] text-[#0f172a] shadow-[0_6px_14px_-6px_rgba(15,23,42,0.4)]' : 'text-slate-500')}>
              <Icon className="h-5 w-5" />
              <span className="w-full truncate text-center">{short(label)}</span>
              {badges[to] > 0 && <span className="absolute right-2 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#e5483a] px-1 text-[9px] font-bold text-white ring-2 ring-white">{badges[to] > 99 ? '99+' : badges[to]}</span>}
            </NavLink>
          </li>
        ))}
        <li>
          <button type="button" onClick={onMore} aria-expanded={moreOpen}
            className={cx('flex w-full flex-col items-center gap-0.5 rounded-2xl px-1 py-1.5 text-[10px] font-medium transition', moreOpen ? 'bg-[#ffffff] text-[#0f172a]' : 'text-slate-500')}>
            <Menu className="h-5 w-5" /><span>More</span>
          </button>
        </li>
      </ul>
    </nav>
  );
}

export default function AppLayout() {
  const auth = useAuth();
  const { user, roles, activeRole, loading, switchRole, signOut, can } = auth;
  const [mobile, setMobile] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [rail, setRail] = useState(readRail);
  const loc = useLocation();
  const nav = useNavigate();
  useEffect(() => setMobile(false), [loc.pathname]);
  const badges = useNavBadges(auth.activeRole, loc.pathname);
  const toggleRail = (v) => { setRail(v); try { localStorage.setItem(RAIL_KEY, v ? 'rail' : 'expanded'); } catch { /* per-visit only */ } };
  if (loading) return <div className="p-10 text-center text-slate-500">Loading…</div>;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  if (user.mustChangePassword && loc.pathname !== '/app/change-password') return <Navigate to="/app/change-password" replace />;
  const items = navFor(activeRole, can);

  const initialsOf = (n = '') => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  // expanded sidebar – same glass language as the rail (frosted panel, raised white active pill)
  const sidebar = (onCollapse) => (
    <nav className="flex h-full flex-col" aria-label="Main navigation">
      <div className="flex items-center gap-3 px-4 pb-3 pt-4">
        <Link to="/" title="BJAS – public portal" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[radial-gradient(circle_at_30%_25%,#c7d2fe,#6d5dfc_45%,#1f4e79)] text-[11px] font-bold text-white shadow-lg shadow-indigo-500/40 ring-2 ring-white/70">BJAS</Link>
        <div className="min-w-0 flex-1 leading-tight">
          <p className="text-[13px] font-semibold text-slate-900">Journal &amp; Research</p>
          <p className="text-[11px] text-slate-500">Management System</p>
        </div>
        {onCollapse && (
          <button type="button" onClick={onCollapse} title="Collapse menu" aria-label="Collapse menu"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/70 text-slate-500 shadow-sm ring-1 ring-slate-900/5 transition hover:scale-110 hover:text-slate-800"><ChevronLeft className="h-4 w-4" /></button>
        )}
      </div>
      <ul className="flex-1 space-y-1 overflow-y-auto px-3 pb-3 [scrollbar-width:thin]">
        {items.map(({ to, label, icon: Icon, end }) => (
          <li key={to}>
            <NavLink to={to} end={end}
              className={({ isActive }) => cx('flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm transition-all duration-200',
                isActive ? 'bg-[#ffffff] font-medium text-[#0f172a] shadow-[0_6px_16px_-6px_rgba(15,23,42,0.35)] ring-1 ring-slate-900/5' : 'text-slate-600 hover:bg-white/60 hover:text-slate-900')}>
              <Icon className="h-[18px] w-[18px] shrink-0" />
              <span className="flex-1 truncate">{label}</span>
              {badges[to] > 0 && <span className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-gradient-to-b from-[#ff6b5b] to-[#e5483a] px-1 text-[10px] font-bold text-white shadow-sm">{badges[to] > 99 ? '99+' : badges[to]}</span>}
            </NavLink>
          </li>
        ))}
      </ul>
      <div className="space-y-1 border-t border-slate-900/5 p-3">
        {!onCollapse && roles.length > 1 && (
          <label className="mb-1 block px-1 sm:hidden">
            <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-400">Acting as</span>
            <select value={activeRole || ''} onChange={(e) => { switchRole(e.target.value); nav('/app'); }}
              className="glass-input w-full rounded-xl border border-white/80 px-3 py-2 text-sm font-medium text-brand-700 ring-1 ring-slate-900/5">
              {roles.map((r) => <option key={r.code} value={r.code}>{ROLE_LABELS[r.code] || r.name}</option>)}
            </select>
          </label>
        )}
        <Link to="/" className="flex items-center gap-3 rounded-2xl px-3 py-2 text-sm text-slate-600 transition hover:bg-white/60 hover:text-slate-900"><Globe className="h-[18px] w-[18px]" />Public portal</Link>
        <Link to="/app/profile" className="flex items-center gap-3 rounded-2xl bg-white/50 px-2.5 py-2 ring-1 ring-slate-900/5 transition hover:bg-white/70">
          <span className="relative shrink-0">
            {user.image
              ? <img src={`/api/public/uploads/${user.image}`} alt="" className="h-9 w-9 rounded-full object-cover ring-2 ring-white" />
              : <span className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-[#f39a6d] to-[#e3643f] text-xs font-semibold text-white ring-2 ring-white">{initialsOf(user.name)}</span>}
            {badges.unread > 0 && <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#e5483a] px-1 text-[9px] font-bold text-white ring-2 ring-white">{badges.unread}</span>}
          </span>
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-sm font-medium text-slate-800">{user.name}</span>
            <span className="block truncate text-xs text-slate-500">{ROLE_LABELS[activeRole] || activeRole}</span>
          </span>
        </Link>
        {!onCollapse && (
          <button type="button" onClick={() => { setMobile(false); setConfirmLogout(true); }}
            className="flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-sm font-medium text-red-600 transition hover:bg-red-50 sm:hidden">
            <LogOut className="h-[18px] w-[18px]" />Sign out
          </button>
        )}
      </div>
    </nav>
  );

  return (
    <div className="flex min-h-full">
      <aside className={cx('sticky top-0 hidden h-screen shrink-0 p-3 transition-[width] duration-300 lg:block', rail ? 'w-[88px]' : 'w-[272px]')}>
        {rail
          ? <Rail items={items} badges={badges} user={user} onExpand={() => toggleRail(false)} />
          : <div className="glass h-full overflow-hidden rounded-[30px]">{sidebar(() => toggleRail(true))}</div>}
      </aside>
      {mobile && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={() => setMobile(false)} />
          <aside className="glass-strong absolute inset-y-2 left-2 w-[min(300px,85vw)] animate-[bjas-drawer_0.25s_ease-out] overflow-hidden rounded-[30px]">{sidebar(null)}</aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="glass-strong sticky top-3 z-20 mx-3 mt-3 flex items-center gap-3 rounded-2xl px-4 py-2.5 sm:mx-6 lg:ml-0">
          <button className="hidden rounded p-1.5 sm:block lg:hidden" onClick={() => setMobile(true)} aria-label="Open menu">{mobile ? <X /> : <Menu />}</button>
          <Link to="/app" className="flex min-w-0 items-center gap-2.5 sm:hidden" aria-label="Dashboard">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[radial-gradient(circle_at_30%_25%,#c7d2fe,#6d5dfc_45%,#1f4e79)] text-[9px] font-bold text-white shadow-md shadow-indigo-500/30 ring-2 ring-white/70">BJAS</span>
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-sm font-semibold text-slate-900">{(user.name || '').split(/\s+/).find((w) => !/^(dr|prof|dasho|mr|ms|mrs)\.?$/i.test(w)) || user.name}</span>
              <span className="block truncate text-[11px] text-slate-500">{ROLE_LABELS[activeRole] || activeRole}</span>
            </span>
          </Link>
          <div className="hidden min-w-0 items-center gap-2 sm:flex">
            <span className="hidden text-xs text-slate-500 sm:inline">Acting as</span>
            <select
              value={activeRole || ''}
              onChange={(e) => { switchRole(e.target.value); nav('/app'); }}
              className="glass-input w-28 min-w-0 max-w-[14rem] truncate rounded-lg border border-white/80 py-1.5 pl-2 pr-7 text-sm font-medium text-brand-700 shadow-sm ring-1 ring-slate-900/5 sm:w-auto"
              aria-label="Switch role"
            >
              {roles.map((r) => <option key={r.code} value={r.code}>{ROLE_LABELS[r.code] || r.name}</option>)}
            </select>
          </div>
          <div className="ml-auto flex items-center gap-1">
            <ThemeToggle className="mr-1" />
            <Notifications />
            <Link to="/app/profile" className="hidden items-center gap-2 rounded-full px-2 py-1 text-sm text-slate-700 transition hover:bg-white/70 sm:flex">
              {user.image ? <img src={`/api/public/uploads/${user.image}`} alt="" className="h-7 w-7 rounded-full object-cover" /> : <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-100 text-brand-700"><User className="h-4 w-4" /></span>}
              <span className="hidden max-w-[10rem] truncate md:inline">{user.name}</span>
            </Link>
            <button onClick={() => setConfirmLogout(true)} className="hidden rounded-full p-2 text-slate-500 sm:block transition hover:bg-red-50 hover:text-red-600" title="Sign out" aria-label="Sign out"><LogOut className="h-5 w-5" /></button>
          </div>
        </header>
        <main className="flex-1 p-4 pb-28 sm:p-6 sm:pb-28 lg:pb-6 lg:pl-3"><Outlet key={activeRole} /></main>
        <BottomBar items={items} badges={badges} onMore={() => setMobile(true)} moreOpen={mobile} />
        <Modal
          open={confirmLogout}
          title="Sign out?"
          size="sm"
          onClose={() => setConfirmLogout(false)}
          footer={<>
            <Button variant="secondary" onClick={() => setConfirmLogout(false)}>Cancel</Button>
            <Button variant="danger" icon={LogOut} onClick={() => { setConfirmLogout(false); signOut(); nav('/login'); }}>Sign out</Button>
          </>}
        >
          <p className="text-sm text-slate-600">Are you sure you want to sign out of the BJAS system? Any unsaved changes on this page will be lost.</p>
        </Modal>
      </div>
    </div>
  );
}
