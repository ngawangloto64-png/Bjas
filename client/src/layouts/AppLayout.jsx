import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell, BookOpen, ClipboardList, FileSearch, FileText, FlaskConical, Gauge, Globe, LayoutDashboard, ListChecks, LogOut, Menu, Megaphone,
  Settings, Shield, SlidersHorizontal, Timer, User, Users, Workflow, X, BarChart3, CalendarDays, Library, Stamp, ScrollText,
} from 'lucide-react';
import { useAuth } from '../lib/auth';
import { api } from '../lib/api';
import { ROLE_LABELS, fmtDateTime } from '../lib/format';
import { Button, Modal, cx } from '../components/ui';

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

export default function AppLayout() {
  const auth = useAuth();
  const { user, roles, activeRole, loading, switchRole, signOut, can } = auth;
  const [mobile, setMobile] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const loc = useLocation();
  const nav = useNavigate();
  useEffect(() => setMobile(false), [loc.pathname]);
  if (loading) return <div className="p-10 text-center text-slate-500">Loading…</div>;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  if (user.mustChangePassword && loc.pathname !== '/app/change-password') return <Navigate to="/app/change-password" replace />;
  const items = navFor(activeRole, can);

  const sidebar = (
    <nav className="flex h-full flex-col">
      <Link to="/" className="flex items-center gap-2 px-4 py-4">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/90 text-xs font-bold text-brand-700 shadow-lg shadow-black/20 ring-1 ring-white/50">BJAS</div>
        <div className="text-sm font-semibold leading-tight text-white">Journal & Research<br /><span className="text-xs font-normal text-brand-100">Management System</span></div>
      </Link>
      <ul className="flex-1 space-y-0.5 overflow-y-auto px-2 pb-4">
        {items.map(({ to, label, icon: Icon, end }) => (
          <li key={to}><NavLink to={to} end={end} className={({ isActive }) => cx('flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition', isActive ? 'bg-white/20 font-medium text-white shadow-inner ring-1 ring-white/25' : 'text-brand-100 hover:bg-white/10 hover:text-white')}><Icon className="h-4 w-4" />{label}</NavLink></li>
        ))}
      </ul>
      <div className="border-t border-white/10 p-2">
        <Link to="/" className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm text-brand-100 transition hover:bg-white/10"><Globe className="h-4 w-4" />Public portal</Link>
      </div>
    </nav>
  );

  return (
    <div className="flex min-h-full">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 p-3 lg:block"><div className="glass-brand h-full overflow-hidden rounded-2xl shadow-2xl shadow-brand-900/30">{sidebar}</div></aside>
      {mobile && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={() => setMobile(false)} />
          <aside className="glass-brand absolute inset-y-2 left-2 w-64 overflow-hidden rounded-2xl shadow-2xl">{sidebar}</aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="glass-strong sticky top-3 z-20 mx-3 mt-3 flex items-center gap-3 rounded-2xl px-4 py-2.5 sm:mx-6 lg:ml-0">
          <button className="rounded p-1.5 lg:hidden" onClick={() => setMobile(true)} aria-label="Open menu">{mobile ? <X /> : <Menu />}</button>
          <div className="flex min-w-0 items-center gap-2">
            <span className="hidden text-xs text-slate-500 sm:inline">Acting as</span>
            <select
              value={activeRole || ''}
              onChange={(e) => { switchRole(e.target.value); nav('/app'); }}
              className="glass-input max-w-[14rem] rounded-lg border border-white/80 py-1.5 pl-2 pr-8 text-sm font-medium text-brand-700 shadow-sm ring-1 ring-slate-900/5"
              aria-label="Switch role"
            >
              {roles.map((r) => <option key={r.code} value={r.code}>{ROLE_LABELS[r.code] || r.name}</option>)}
            </select>
          </div>
          <div className="ml-auto flex items-center gap-1">
            <Notifications />
            <Link to="/app/profile" className="flex items-center gap-2 rounded-full px-2 py-1 text-sm text-slate-700 transition hover:bg-white/70">
              {user.image ? <img src={`/api/public/uploads/${user.image}`} alt="" className="h-7 w-7 rounded-full object-cover" /> : <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-100 text-brand-700"><User className="h-4 w-4" /></span>}
              <span className="hidden max-w-[10rem] truncate md:inline">{user.name}</span>
            </Link>
            <button onClick={() => setConfirmLogout(true)} className="rounded-full p-2 text-slate-500 transition hover:bg-red-50 hover:text-red-600" title="Sign out" aria-label="Sign out"><LogOut className="h-5 w-5" /></button>
          </div>
        </header>
        <main className="flex-1 p-4 sm:p-6 lg:pl-3"><Outlet key={activeRole} /></main>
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
