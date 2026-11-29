import { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  BookOpen,
  CalendarDays,
  Check,
  ChevronDown,
  CircleHelp,
  ClipboardList,
  FileStack,
  LayoutDashboard,
  LogOut,
  Map,
  Menu,
  MessageSquareText,
  Search,
  Settings,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import FloatingAssistant from './FloatingAssistant';
import { Logo, StatusBadge } from './ui';
import { notifications, searchItems } from '../data/demoData';

const navGroups = [
  {
    label: 'Workspace',
    items: [
      { to: '/', icon: LayoutDashboard, label: 'Overview' },
      { to: '/upload', icon: FileStack, label: 'My Materials' },
      { to: '/topic-map', icon: Map, label: 'Topic Map' },
    ],
  },
  {
    label: 'Diagnose',
    items: [
      { to: '/quiz', icon: Target, label: 'Check Your Level' },
      { to: '/gap-report', icon: BarChart3, label: 'Gap Analysis' },
    ],
  },
  {
    label: 'Improve',
    items: [
      { to: '/revision-plan', icon: CalendarDays, label: 'Revision Planner' },
      { to: '/explain', icon: MessageSquareText, label: 'AI Study Assistant' },
      { to: '/progress', icon: BookOpen, label: 'Progress Analytics' },
    ],
  },
];

const pageTitles = {
  '/': 'Overview',
  '/upload': 'My Materials',
  '/topic-map': 'Topic Map',
  '/quiz': 'Check Your Level',
  '/gap-report': 'Gap Analysis',
  '/revision-plan': 'Revision Planner',
  '/explain': 'AI Study Assistant',
  '/progress': 'Progress Analytics',
  '/settings': 'Settings',
};

const pageItems = Object.entries(pageTitles).map(([path, label]) => ({ label, path, group: 'Pages' }));

const teacherNavGroups = [
  {
    label: 'Teaching',
    items: [
      { to: '/teacher/classes', icon: ClipboardList, label: 'My Classes' },
    ],
  },
];

const teacherPageTitles = {
  '/teacher/classes': 'My Classes',
  '/settings': 'Settings',
};

const teacherPageItems = Object.entries(teacherPageTitles).map(([path, label]) => ({ label, path, group: 'Pages' }));

function Dropdown({ open, onClose, children, className = '' }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const handle = (event) => {
      if (ref.current && !ref.current.contains(event.target)) onClose();
    };
    document.addEventListener('mousedown', handle);
    return () => document.removeEventListener('mousedown', handle);
  }, [open, onClose]);
  if (!open) return null;
  return <div ref={ref} className={`absolute right-0 top-[calc(100%+10px)] z-50 animate-scale-in ${className}`}>{children}</div>;
}

export default function Layout() {
  const { user, demo, logout } = useAuth();
  const isTeacher = user?.role === 'teacher';
  const activeGroups = isTeacher ? teacherNavGroups : navGroups;
  const activeTitles = isTeacher ? teacherPageTitles : pageTitles;
  const activePageItems = isTeacher ? teacherPageItems : pageItems;
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [openMenu, setOpenMenu] = useState(null);
  const [readNotifications, setReadNotifications] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
    setOpenMenu(null);
    setPaletteOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onKey = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen(true);
      }
      if (event.key === 'Escape') {
        setPaletteOpen(false);
        setOpenMenu(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const results = useMemo(() => {
    const term = query.trim().toLowerCase();
    const items = demo && !isTeacher ? [...activePageItems, ...searchItems] : activePageItems;
    if (!term) return items.slice(0, 6);
    return items.filter((item) => item.label.toLowerCase().includes(term)).slice(0, 8);
  }, [query, demo, isTeacher, activePageItems]);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const activeNotifications = demo ? notifications : [];
  const unread = activeNotifications.filter((n) => n.unread).length && !readNotifications;
  const initials = user?.initials || user?.username?.[0]?.toUpperCase() || 'A';

  return (
    <div className="min-h-screen bg-canvas">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-[248px] flex-col border-r border-slate-200 bg-white transition-transform duration-300 lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full'
        }`}
      >
        <div className="flex h-[72px] shrink-0 items-center justify-between border-b border-slate-100 px-5">
          <NavLink to="/" aria-label="GapFinder AI home"><Logo /></NavLink>
          <button className="gf-icon-btn lg:hidden" onClick={() => setMobileOpen(false)} aria-label="Close menu">
            <X className="h-5 w-5" />
          </button>
        </div>

        {demo && (
          <div className="mx-4 mt-4 rounded-xl border border-indigo-200 bg-gradient-to-br from-indigo-50 to-white p-3">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-indigo-700">
              <Sparkles className="h-3.5 w-3.5" /> Demo workspace
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
              {isTeacher
                ? 'Sample classes are loaded. Open a class gap report to explore.'
                : 'Full ECE sample data is loaded. Explore every screen.'}
            </p>
          </div>
        )}

        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-5">
          {activeGroups.map((group) => (
            <div key={group.label}>
              <p className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-[0.13em] text-slate-400">
                {group.label}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) => `gf-nav-link ${isActive ? 'gf-nav-active' : ''}`}
                  >
                    <item.icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.9} />
                    <span className="truncate">{item.label}</span>
                    {item.to === '/gap-report' && (
                      <span className="ml-auto h-1.5 w-1.5 rounded-full bg-red-500" />
                    )}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-slate-100 p-3">
          <NavLink
            to="/settings"
            className={({ isActive }) => `gf-nav-link ${isActive ? 'gf-nav-active' : ''}`}
          >
            <Settings className="h-[18px] w-[18px]" strokeWidth={1.9} />
            Settings
          </NavLink>
          <div className="mt-2 flex items-center gap-2.5 rounded-xl bg-slate-50 p-2.5">
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-indigo-100 to-violet-100 text-xs font-bold text-indigo-700 ring-1 ring-indigo-200">
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-ink">{user?.username || 'Student'}</p>
              <p className="truncate text-[10px] text-slate-400">{demo ? (isTeacher ? 'Demo teacher' : 'Demo student') : user?.email}</p>
            </div>
            <button onClick={handleLogout} className="gf-icon-btn !h-8 !w-8" title="Sign out" aria-label="Sign out">
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {mobileOpen && (
        <button
          className="fixed inset-0 z-40 bg-navy/40 backdrop-blur-sm lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation"
        />
      )}

      {/* Top bar */}
      <div className="sticky top-0 z-30 h-[72px] border-b border-slate-200/80 bg-white/85 backdrop-blur-xl lg:pl-[248px]">
        <div className="mx-auto flex h-full max-w-[1500px] items-center gap-3 px-4 sm:px-6 lg:px-8">
          <button className="gf-icon-btn lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open menu">
            <Menu className="h-5 w-5" />
          </button>
          <div className="hidden min-w-0 sm:block">
            <p className="truncate text-[13px] font-semibold text-ink">
              {activeTitles[location.pathname]
                || (isTeacher && location.pathname.startsWith('/teacher/classes/') ? 'Class gap report' : 'GapFinder AI')}
            </p>
            <p className="truncate text-[11px] text-slate-400">
              {isTeacher
                ? (demo ? 'Teacher demo workspace' : 'Teacher workspace')
                : (demo ? 'ECE Final Examination · Demo data' : user?.program || 'Student workspace')}
            </p>
          </div>

          <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
            <button
              onClick={() => setPaletteOpen(true)}
              className="hidden h-9 w-52 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-left text-xs text-slate-400 shadow-sm transition hover:border-slate-300 md:flex lg:w-64"
            >
              <Search className="h-4 w-4" />
              <span className="flex-1">Search topics or pages…</span>
              <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-sans text-[10px] text-slate-400">⌘K</kbd>
            </button>
            <button className="gf-icon-btn md:hidden" onClick={() => setPaletteOpen(true)} aria-label="Search">
              <Search className="h-[18px] w-[18px]" />
            </button>

            {/* Notifications */}
            <div className="relative">
              <button
                className="gf-icon-btn relative"
                onClick={() => setOpenMenu(openMenu === 'notifications' ? null : 'notifications')}
                aria-label="Notifications"
              >
                <Bell className="h-[18px] w-[18px]" />
                {unread > 0 && <span className="absolute right-2 top-1.5 h-2 w-2 rounded-full bg-indigo-500 ring-2 ring-white" />}
              </button>
              <Dropdown open={openMenu === 'notifications'} onClose={() => setOpenMenu(null)} className="w-[320px]">
                <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
                  <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                    <p className="text-sm font-semibold text-ink">Notifications</p>
                    <button onClick={() => setReadNotifications(true)} className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800">
                      Mark all read
                    </button>
                  </div>
                  <div className="max-h-80 overflow-y-auto">
                    {activeNotifications.length ? activeNotifications.map((item) => (
                      <div key={item.id} className="flex gap-3 border-b border-slate-50 px-4 py-3 last:border-0">
                        <div className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg ${item.unread && !readNotifications ? 'bg-indigo-50 text-indigo-600' : 'bg-slate-100 text-slate-500'}`}>
                          {item.icon === 'calendar' ? <CalendarDays className="h-4 w-4" /> : item.icon === 'file' ? <FileStack className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-ink">{item.title}</p>
                          <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{item.body}</p>
                          <p className="mt-1 text-[10px] text-slate-400">{item.time}</p>
                        </div>
                      </div>
                    )) : (
                      <p className="px-4 py-6 text-center text-xs text-muted">You’re all caught up.</p>
                    )}
                  </div>
                </div>
              </Dropdown>
            </div>

            {/* Help */}
            <div className="relative">
              <button
                className="gf-icon-btn hidden sm:inline-flex"
                onClick={() => setOpenMenu(openMenu === 'help' ? null : 'help')}
                aria-label="Help"
              >
                <CircleHelp className="h-[18px] w-[18px]" />
              </button>
              <Dropdown open={openMenu === 'help'} onClose={() => setOpenMenu(null)} className="w-[286px]">
                <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white p-2 shadow-xl">
                  <p className="px-2 py-2 text-xs font-bold uppercase tracking-wider text-slate-400">How it works</p>
                  {activePageItems.slice(0, 6).map((item) => (
                    <button
                      key={item.label}
                      onClick={() => { navigate(item.path); setOpenMenu(null); }}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      {item.label}<ChevronDown className="h-3.5 w-3.5 -rotate-90 text-slate-300" />
                    </button>
                  ))}
                  <div className="mt-2 rounded-xl bg-indigo-50 p-3 text-[11px] leading-relaxed text-indigo-800">
                    Tip: press <kbd className="rounded bg-white px-1 font-semibold">⌘K</kbd> to jump anywhere.
                  </div>
                </div>
              </Dropdown>
            </div>

            {/* Profile */}
            <div className="relative">
              <button
                onClick={() => setOpenMenu(openMenu === 'profile' ? null : 'profile')}
                className="flex items-center gap-2 rounded-xl p-1 pr-2 transition hover:bg-slate-100"
              >
                <span className="grid h-8 w-8 place-items-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-500 text-[11px] font-bold text-white">{initials}</span>
                <ChevronDown className="hidden h-3.5 w-3.5 text-slate-400 sm:block" />
              </button>
              <Dropdown open={openMenu === 'profile'} onClose={() => setOpenMenu(null)} className="w-[248px]">
                <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white p-2 shadow-xl">
                  <div className="border-b border-slate-100 px-2.5 pb-3 pt-2">
                    <p className="text-sm font-semibold text-ink">{user?.username}</p>
                    <p className="truncate text-[11px] text-muted">{user?.email}</p>
                    <div className="mt-2">{demo ? <StatusBadge status="medium" label="Demo account" /> : <StatusBadge status="strong" label={isTeacher ? 'Teacher account' : 'Active student'} />}</div>
                  </div>
                  <button onClick={() => { navigate('/settings'); setOpenMenu(null); }} className="mt-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50">
                    <Settings className="h-4 w-4 text-slate-400" /> Account settings
                  </button>
                  <button onClick={handleLogout} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-red-600 hover:bg-red-50">
                    <LogOut className="h-4 w-4" /> {demo ? 'Exit demo' : 'Sign out'}
                  </button>
                </div>
              </Dropdown>
            </div>
          </div>
        </div>
      </div>

      {/* Main */}
      <main className="mx-auto max-w-[1500px] px-4 pb-14 pt-7 sm:px-6 lg:pl-[272px] lg:pr-8">
        <Outlet />
      </main>

      {/* Command palette */}
      {paletteOpen && (
        <div className="fixed inset-0 z-[70] flex items-start justify-center px-4 pt-[12vh]">
          <div className="absolute inset-0 bg-navy/40 backdrop-blur-sm animate-fade-in" onClick={() => setPaletteOpen(false)} />
          <div className="relative w-full max-w-xl animate-scale-in overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center gap-3 border-b border-slate-100 px-4">
              <Search className="h-5 w-5 text-slate-400" />
              <input
                autoFocus
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search pages and topics…"
                className="w-full bg-transparent py-4 text-sm outline-none placeholder:text-slate-400"
              />
              <button onClick={() => setPaletteOpen(false)} className="rounded-md border border-slate-200 px-1.5 py-0.5 text-[10px] text-slate-400">ESC</button>
            </div>
            <div className="max-h-[52vh] overflow-y-auto p-2">
              {results.length === 0 ? (
                <div className="px-3 py-10 text-center text-sm text-muted">No matches for “{query}”.</div>
              ) : (
                results.map((item) => (
                  <button
                    key={`${item.group}-${item.label}`}
                    onClick={() => { navigate(item.path); setPaletteOpen(false); setQuery(''); }}
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-slate-50"
                  >
                    <div className="grid h-8 w-8 place-items-center rounded-lg bg-indigo-50 text-indigo-600">
                      {item.group === 'Topics' ? <Target className="h-4 w-4" /> : <LayoutDashboard className="h-4 w-4" />}
                    </div>
                    <div className="flex-1">
                      <p className="text-[13px] font-semibold text-ink">{item.label}</p>
                      <p className="text-[11px] text-slate-400">{item.group}</p>
                    </div>
                    <Check className="h-4 w-4 text-slate-300" />
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Floating AI study assistant — student workspace only */}
      {!isTeacher && <FloatingAssistant hidden={mobileOpen} />}
    </div>
  );
}
