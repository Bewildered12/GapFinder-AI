import { useEffect } from 'react';
import {
  AlertCircle,
  Check,
  ChevronRight,
  CircleDashed,
  Sparkles,
  Target,
  X,
} from 'lucide-react';

export const STATUS_META = {
  weak: { label: 'Weak', color: '#EF4444', bg: 'bg-red-50', text: 'text-red-700', ring: 'ring-red-200', dot: 'bg-red-500' },
  medium: { label: 'Medium', color: '#F59E0B', bg: 'bg-amber-50', text: 'text-amber-700', ring: 'ring-amber-200', dot: 'bg-amber-500' },
  strong: { label: 'Strong', color: '#10B981', bg: 'bg-emerald-50', text: 'text-emerald-700', ring: 'ring-emerald-200', dot: 'bg-emerald-500' },
  unassessed: { label: 'Not assessed', color: '#94A3B8', bg: 'bg-slate-100', text: 'text-slate-600', ring: 'ring-slate-200', dot: 'bg-slate-400' },
  insufficient_evidence: { label: 'Limited evidence', color: '#F59E0B', bg: 'bg-amber-50', text: 'text-amber-700', ring: 'ring-amber-200', dot: 'bg-amber-400' },
};

export const formatFileSize = (bytes = 0) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

export const formatDate = (value, options = {}) => {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...options,
  });
};

export const formatTime = (value) => {
  if (!value) return '—';
  return new Date(value).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
};

export function Logo({ compact = false, dark = false }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="relative grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-indigo-600 to-indigo-500 shadow-[0_6px_16px_-6px_rgba(99,102,241,0.8)]">
        <Target className="h-[18px] w-[18px] text-white" strokeWidth={2.4} />
        <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-emerald-400 ring-2 ring-white" />
      </div>
      {!compact && (
        <div className="leading-tight">
          <div className={`text-[15px] font-bold tracking-[-0.02em] ${dark ? 'text-white' : 'text-ink'}`}>
            GapFinder <span className="text-indigo-500">AI</span>
          </div>
          <div className={`text-[10px] font-medium tracking-wide ${dark ? 'text-indigo-200' : 'text-slate-400'}`}>
            Find what you don't know
          </div>
        </div>
      )}
    </div>
  );
}

export function Card({ className = '', children, ...props }) {
  return (
    <div className={`gf-card ${className}`} {...props}>
      {children}
    </div>
  );
}

export function PageHeader({ kicker, title, subtitle, actions }) {
  return (
    <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between animate-fade-up">
      <div className="min-w-0">
        {kicker && <p className="gf-kicker mb-1.5">{kicker}</p>}
        <h1 className="gf-title">{title}</h1>
        {subtitle && <p className="gf-subtitle max-w-2xl">{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function SectionHeader({ title, description, action, className = '' }) {
  return (
    <div className={`mb-4 flex flex-wrap items-end justify-between gap-3 ${className}`}>
      <div>
        <h2 className="gf-heading">{title}</h2>
        {description && <p className="mt-0.5 text-xs text-muted">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function StatusBadge({ status, label, size = 'sm' }) {
  const meta = STATUS_META[status] || STATUS_META.unassessed;
  return (
    <span
      className={`${meta.bg} ${meta.text} ring-1 ${meta.ring} inline-flex items-center gap-1.5 rounded-full font-semibold ${size === 'sm' ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
      {label || meta.label}
    </span>
  );
}

export function PriorityBadge({ priority }) {
  const tone = priority === 'High'
    ? 'bg-red-50 text-red-700 ring-red-200'
    : priority === 'Medium'
      ? 'bg-amber-50 text-amber-700 ring-amber-200'
      : 'bg-slate-100 text-slate-600 ring-slate-200';
  return <span className={`gf-badge ring-1 ${tone}`}>{priority} priority</span>;
}

export function ProgressBar({ value, color, className = '', trackClassName = '' }) {
  const meta = STATUS_META[color] || null;
  const fill = color?.startsWith('#') ? color : meta?.color || '#6366F1';
  return (
    <div className={`gf-track ${trackClassName}`}>
      <div
        className={`gf-fill ${className}`}
        style={{ width: `${Math.max(0, Math.min(100, value || 0))}%`, backgroundColor: fill }}
      />
    </div>
  );
}

export function ScoreRing({ value, size = 148, stroke = 11, color = '#6366F1', label, sublabel, children }) {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (Math.max(0, Math.min(100, value)) / 100) * circumference;
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#E8ECF5" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 900ms cubic-bezier(0.22,1,0.36,1)' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        {children || (
          <>
            <span className="gf-mono text-3xl font-bold tracking-tight text-ink">{value}%</span>
            {label && <span className="mt-0.5 text-[11px] font-semibold text-slate-500">{label}</span>}
            {sublabel && <span className="text-[10px] text-slate-400">{sublabel}</span>}
          </>
        )}
      </div>
    </div>
  );
}

export function StatCard({ label, value, suffix, delta, icon: Icon, tone = 'indigo', hint }) {
  const tones = {
    indigo: 'bg-indigo-50 text-indigo-600 ring-indigo-100',
    navy: 'bg-slate-100 text-navy ring-slate-200',
    red: 'bg-red-50 text-red-600 ring-red-100',
    amber: 'bg-amber-50 text-amber-600 ring-amber-100',
    emerald: 'bg-emerald-50 text-emerald-600 ring-emerald-100',
  };
  return (
    <Card className="p-5 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_16px_36px_-18px_rgba(15,23,42,0.35)]">
      <div className="flex items-start justify-between gap-3">
        <div className={`grid h-10 w-10 place-items-center rounded-xl ring-1 ${tones[tone]}`}>
          <Icon className="h-[18px] w-[18px]" strokeWidth={2.1} />
        </div>
        {delta && (
          <span className={`gf-badge ${delta.startsWith('+') ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
            {delta}
          </span>
        )}
      </div>
      <div className="mt-4 flex items-baseline gap-1">
        <span className="gf-mono text-[28px] font-bold leading-none tracking-[-0.04em] text-ink">{value}</span>
        {suffix && <span className="text-sm font-semibold text-muted">{suffix}</span>}
      </div>
      <p className="mt-1.5 text-[13px] font-medium text-slate-600">{label}</p>
      {hint && <p className="mt-0.5 text-[11px] text-slate-400">{hint}</p>}
    </Card>
  );
}

export function EmptyState({ icon: Icon = CircleDashed, title, description, action }) {
  return (
    <div className="gf-empty animate-fade-in">
      <div className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100">
        <Icon className="h-6 w-6" />
      </div>
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-xs leading-relaxed text-muted">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Skeleton({ className = '' }) {
  return <div className={`gf-skeleton ${className}`} />;
}

export function LoadingBlock({ rows = 4 }) {
  return (
    <div className="space-y-4 animate-fade-in">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-32 rounded-2xl" />)}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        {Array.from({ length: rows }).map((_, i) => <Skeleton key={i} className="h-56 rounded-2xl" />)}
      </div>
    </div>
  );
}

export function Tabs({ tabs, active, onChange, className = '' }) {
  return (
    <div className={`inline-flex flex-wrap gap-1 rounded-xl bg-slate-100/80 p-1 ${className}`}>
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          onClick={() => onChange(tab.id)}
          className={`rounded-lg px-3.5 py-2 text-[13px] font-semibold transition-all ${
            active === tab.id
              ? 'bg-white text-ink shadow-sm ring-1 ring-slate-200'
              : 'text-muted hover:text-ink'
          }`}
        >
          {tab.label}
          {tab.count !== undefined && (
            <span className={`ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] ${active === tab.id ? 'bg-indigo-50 text-indigo-600' : 'bg-slate-200 text-slate-500'}`}>
              {tab.count}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

export function Modal({ open, onClose, title, description, children, footer, width = 'max-w-lg' }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-navy/40 backdrop-blur-sm animate-fade-in" onClick={onClose} />
      <div className={`relative w-full ${width} animate-scale-in rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl`}>
        <button onClick={onClose} className="gf-icon-btn absolute right-4 top-4" aria-label="Close dialog">
          <X className="h-4 w-4" />
        </button>
        {title && <h2 className="pr-8 text-lg font-bold tracking-tight text-ink">{title}</h2>}
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
        <div className="mt-5">{children}</div>
        {footer && <div className="mt-6 flex flex-wrap justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
}

export function Toast({ toast, onClose }) {
  if (!toast) return null;
  const tone = toast.tone === 'error'
    ? 'border-red-200 bg-red-50 text-red-800'
    : toast.tone === 'info'
      ? 'border-indigo-200 bg-indigo-50 text-indigo-800'
      : 'border-emerald-200 bg-emerald-50 text-emerald-800';
  const Icon = toast.tone === 'error' ? AlertCircle : toast.tone === 'info' ? Sparkles : Check;
  return (
    <div className="fixed bottom-5 right-5 z-[90] flex max-w-sm animate-fade-up items-start gap-3 rounded-xl border px-4 py-3 text-sm shadow-lg backdrop-blur-xl">
      <div className={`rounded-lg p-1.5 ${tone}`}><Icon className="h-4 w-4" /></div>
      <div className={`flex-1 ${tone} border-0 bg-transparent`}>{toast.message}</div>
      <button onClick={onClose} className="text-slate-400 hover:text-slate-700" aria-label="Dismiss">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

export function Breadcrumb({ items }) {
  return (
    <div className="mb-4 flex items-center gap-1 text-xs text-muted">
      {items.map((item, index) => (
        <span key={item.label} className="flex items-center gap-1">
          {index > 0 && <ChevronRight className="h-3 w-3 text-slate-300" />}
          <span className={index === items.length - 1 ? 'font-semibold text-slate-700' : ''}>{item.label}</span>
        </span>
      ))}
    </div>
  );
}
