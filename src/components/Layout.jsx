import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import {
  LayoutDashboard,
  Upload,
  Map,
  HelpCircle,
  BarChart3,
  BookOpen,
  Calendar,
  MessageCircle,
  LogOut,
  Target,
  Menu,
  X,
} from 'lucide-react';

const navItems = [
  { to: '/', icon: LayoutDashboard, label: 'Dashboard' },
  { to: '/upload', icon: Upload, label: 'Upload Materials' },
  { to: '/topic-map', icon: Map, label: 'Topic Map' },
  { to: '/quiz', icon: HelpCircle, label: 'Diagnostic Quiz' },
  { to: '/gap-report', icon: Target, label: 'Gap Report' },
  { to: '/revision-plan', icon: Calendar, label: 'Revision Plan' },
  { to: '/explain', icon: MessageCircle, label: 'Explain Topic' },
  { to: '/progress', icon: BarChart3, label: 'Progress' },
];

function Brand() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 flex items-center justify-center shadow-sm shadow-indigo-500/30">
        <Target className="w-5 h-5 text-white" />
      </div>
      <div className="leading-tight">
        <h1 className="text-base font-bold tracking-tight text-slate-900">GapFinder AI</h1>
        <p className="text-[11px] text-slate-400">Find what you don't know</p>
      </div>
    </div>
  );
}

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="flex h-screen bg-slate-50">
      {/* Mobile top bar */}
      <div className="lg:hidden fixed top-0 inset-x-0 h-16 bg-white/80 backdrop-blur border-b border-slate-200 flex items-center justify-between px-4 z-40">
        <Brand />
        <button
          onClick={() => setMobileOpen(true)}
          className="p-2 rounded-lg text-slate-600 hover:bg-slate-100"
          aria-label="Open menu"
        >
          <Menu className="w-5 h-5" />
        </button>
      </div>

      {/* Sidebar */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-50 w-64 bg-white border-r border-slate-200 flex flex-col
          transform transition-transform duration-300 lg:translate-x-0
          ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
        <div className="p-5 border-b border-slate-100 flex items-center justify-between">
          <Brand />
          <button
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
            aria-label="Close menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          <p className="px-3.5 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Workspace
          </p>
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) => (isActive ? 'nav-link-active' : 'nav-link')}
            >
              <item.icon className="w-[18px] h-[18px]" />
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="p-3 border-t border-slate-100">
          <div className="flex items-center gap-2.5 p-2 rounded-lg hover:bg-slate-50 transition-colors">
            <div className="w-9 h-9 rounded-full bg-gradient-to-br from-indigo-100 to-violet-100 ring-1 ring-indigo-200 flex items-center justify-center shrink-0">
              <span className="text-sm font-bold text-indigo-700">
                {user?.username?.[0]?.toUpperCase() || 'U'}
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-800 truncate">{user?.username}</p>
              <p className="text-[11px] text-slate-400 truncate">{user?.email}</p>
            </div>
            <button
              onClick={handleLogout}
              className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
              title="Logout"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-40 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Main Content */}
      <main className="flex-1 lg:ml-0 overflow-y-auto bg-slate-50 pt-16 lg:pt-0">
        <div className="max-w-6xl mx-auto p-5 sm:p-8 animate-fade-in">
          <Outlet />
        </div>
      </main>
    </div>
  );
}