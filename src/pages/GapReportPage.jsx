import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  CalendarDays,
  Check,
  ChevronRight,
  ClipboardList,
  Download,
  FileText,
  Info,
  Lightbulb,
  RefreshCw,
  Sparkles,
  Target,
  TrendingUp,
  TriangleAlert,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  Cell,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { getGapReport, getProgress } from '../api';
import {
  Card,
  EmptyState,
  LoadingBlock,
  PageHeader,
  PriorityBadge,
  ProgressBar,
  ScoreRing,
  SectionHeader,
  StatusBadge,
  Tabs,
  formatDate,
  STATUS_META,
} from '../components/ui';

function DistributionDonut({ items, total }) {
  return (
    <div className="relative h-[180px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={items} layout="vertical" margin={{ left: 0, right: 8, top: 0, bottom: 0 }}>
          <XAxis type="number" domain={[0, Math.max(total, 1)]} hide />
          <YAxis type="category" dataKey="name" width={62} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
          <Tooltip cursor={{ fill: '#f8fafc' }} content={({ active, payload }) => active && payload?.length ? (
            <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] shadow-lg">
              <span className="font-semibold">{payload[0].payload.name}</span>: {payload[0].value} topics
            </div>
          ) : null} />
          <Bar dataKey="value" radius={[0, 6, 6, 0]} barSize={22}>
            {items.map((item) => <Cell key={item.name} fill={item.color} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function GapCard({ item, rank, expanded, onToggle }) {
  const meta = STATUS_META[item.status];
  return (
    <Card className={`overflow-hidden p-0 transition ${rank <= 3 ? 'border-l-4' : ''}`} style={{ borderLeftColor: rank <= 3 ? meta.color : undefined }}>
      <button onClick={onToggle} className="flex w-full flex-wrap items-center gap-3 p-4 text-left transition hover:bg-slate-50/60 sm:flex-row sm:items-start sm:p-5">
        <div className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl text-xs font-bold ${rank <= 3 ? 'bg-navy text-white' : 'bg-slate-100 text-slate-600'}`}>#{rank}</div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-bold text-ink sm:text-[15px]">{item.topic}</h3>
            <StatusBadge status={item.status} />
            {item.evidenceState === 'insufficient_evidence' && <StatusBadge status="insufficient_evidence" />}
            {item.confidentMastery && <span className="gf-badge bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200">Confirmed mastery</span>}
            {item.importance === 'High' && <span className="gf-badge bg-red-50 text-red-700 ring-1 ring-red-200">High exam importance</span>}
            <span className="text-[10px] font-medium text-slate-400">{item.subject}</span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-muted">{item.reason}</p>
          <p className="mt-1 text-[10px] text-slate-400">
            {item.questionsAttempted ?? item.totalQuestions ?? 0} question(s) attempted
            {item.assessmentAttempts ? ` · ${item.assessmentAttempts} assessment(s)` : ''}
            {item.unanswered ? ` · ${item.unanswered} unanswered` : ''}
            {item.confidence ? ` · ${item.confidence} confidence` : ''}
          </p>
        </div>
        <div className="flex w-full items-center gap-4 sm:w-auto sm:shrink-0">
          <div className="text-right">
            <p className="gf-mono text-xl font-bold leading-none" style={{ color: meta.color }}>{item.scorePercent}%</p>
            <p className="mt-1 text-[10px] text-slate-400">mastery</p>
          </div>
          <div className="hidden text-right md:block">
            <p className="gf-mono text-sm font-bold text-ink">{item.priorityScore}</p>
            <p className="text-[10px] text-slate-400">priority</p>
          </div>
          <ChevronRight className={`h-4 w-4 text-slate-400 transition-transform ${expanded ? 'rotate-90' : ''}`} />
        </div>
      </button>

      <div className="px-4 pb-4 sm:px-5 sm:pb-5">
        <div className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-4">
          {[
            { label: 'Accuracy', value: `${item.correct}/${item.totalQuestions}`, icon: Target },
            { label: 'Exam frequency', value: `${item.examFrequency}×`, icon: BarChart3 },
            { label: 'Wrong answers', value: item.wrong, icon: TriangleAlert },
            { label: 'Priority score', value: item.priorityScore, icon: TrendingUp },
          ].map((stat) => (
            <div key={stat.label} className="flex items-center gap-2 rounded-lg bg-slate-50/80 px-2.5 py-2">
              <stat.icon className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
              <div className="min-w-0">
                <p className="text-[10px] text-slate-400">{stat.label}</p>
                <p className="gf-mono text-xs font-bold text-ink">{stat.value}</p>
              </div>
            </div>
          ))}
        </div>

        {expanded && (
          <div className="mt-4 grid gap-4 animate-fade-in lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="mb-3 flex items-center gap-1.5 text-xs font-bold text-ink"><BarChart3 className="h-3.5 w-3.5 text-indigo-500" /> Accuracy by subtopic</p>
              <div className="space-y-3">
                {item.accuracy.map((sub) => (
                  <div key={sub.subtopic}>
                    <div className="mb-1 flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-600">{sub.subtopic}</span>
                      <span className="gf-mono font-bold" style={{ color: STATUS_META[sub.score >= 75 ? 'strong' : sub.score >= 40 ? 'medium' : 'weak'].color }}>{sub.score}%</span>
                    </div>
                    <ProgressBar value={sub.score} color={sub.score >= 75 ? 'strong' : sub.score >= 40 ? 'medium' : 'weak'} className="!h-1.5" />
                  </div>
                ))}
              </div>
            </div>
            <div className="space-y-3">
              <div className="rounded-xl border border-red-200 bg-red-50/60 p-3.5">
                <p className="flex items-center gap-1.5 text-xs font-bold text-red-800"><TriangleAlert className="h-3.5 w-3.5" /> Why you're struggling</p>
                <p className="mt-1.5 text-xs leading-relaxed text-red-900/80">{item.wrongConcept}</p>
              </div>
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5">
                <p className="flex items-center gap-1.5 text-xs font-bold text-indigo-800"><Lightbulb className="h-3.5 w-3.5" /> Suggested learning actions</p>
                <ul className="mt-2 space-y-1.5">
                  {item.suggestedActions.map((action) => (
                    <li key={action} className="flex items-start gap-2 text-[11px] leading-relaxed text-indigo-900/80">
                      <Check className="mt-0.5 h-3 w-3 shrink-0 text-indigo-500" /> {action}
                    </li>
                  ))}
                </ul>
              </div>
              <p className="flex items-center gap-1.5 text-[10px] text-slate-400"><FileText className="h-3 w-3" /> {item.citation}</p>
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}

export default function GapReportPage() {
  const [report, setReport] = useState([]);
  const [progress, setProgress] = useState({});
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('overview');
  const [expanded, setExpanded] = useState({});

  useEffect(() => {
    Promise.all([getGapReport().catch(() => ({ data: { gap_report: [] } })), getProgress().catch(() => ({ data: { progress: {} } }))])
      .then(([reportRes, progressRes]) => {
        setReport(reportRes.data.gap_report || []);
        setProgress(progressRes.data.progress || {});
      })
      .finally(() => setLoading(false));
  }, []);

  const sorted = useMemo(() => [...report].sort((a, b) => b.priorityScore - a.priorityScore), [report]);
  const counts = useMemo(() => ({
    weak: report.filter((item) => item.status === 'weak').length,
    medium: report.filter((item) => item.status === 'medium').length,
    strong: report.filter((item) => item.status === 'strong').length,
  }), [report]);
  const distribution = [
    { name: 'Weak', value: counts.weak, color: STATUS_META.weak.color },
    { name: 'Medium', value: counts.medium, color: STATUS_META.medium.color },
    { name: 'Strong', value: counts.strong, color: STATUS_META.strong.color },
  ];
  const avgScore = report.length ? Math.round(report.reduce((sum, item) => sum + item.scorePercent, 0) / report.length) : 0;
  const attempts = (progress.attempts || []).map((attempt) => ({
    ...attempt,
    date: attempt.date || attempt.completed_at,
    score: attempt.score ?? attempt.score_percent ?? 0,
  }));
  const latestAttempt = attempts[attempts.length - 1];
  const attemptScores = attempts.map((attempt) => attempt.score);
  const subjectCount = new Set(report.map((item) => item.subject).filter(Boolean)).size;
  const firstScore = attemptScores[0] ?? avgScore;
  const scoreChange = (latestAttempt?.score ?? avgScore) - firstScore;
  const chartData = [...report].sort((a, b) => a.scorePercent - b.scorePercent).map((item) => ({
    topic: item.topic.length > 24 ? `${item.topic.slice(0, 22)}…` : item.topic,
    full: item.topic,
    score: item.scorePercent,
    status: item.status,
    frequency: item.examFrequency,
  }));

  if (loading) return <div><PageHeader title="Knowledge gap report" subtitle="Analysing your latest diagnostic…" /><LoadingBlock rows={3} /></div>;

  if (!report.length) {
    return (
      <div>
        <PageHeader title="Knowledge gap report" subtitle="A precise diagnosis of what you know and what you don't." />
        <EmptyState icon={ClipboardList} title="No report yet" description="Check your level to generate your personalised knowledge gap report." action={<Link to="/quiz" className="gf-btn-indigo">Check your level</Link>} />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        kicker="Signature diagnosis"
        title="Knowledge gap report"
        subtitle={[
          latestAttempt?.date ? formatDate(latestAttempt.date, { year: undefined }) : null,
          `${report.length} topics tracked`,
          subjectCount ? `across ${subjectCount} subject${subjectCount === 1 ? '' : 's'}` : null,
          report.some((item) => item.evidenceState === 'insufficient_evidence' || item.status === 'unassessed')
            ? `${report.filter((item) => item.evidenceState === 'insufficient_evidence' || item.status === 'unassessed').length} need more evidence`
            : null,
        ].filter(Boolean).join(' · ')}
        actions={
          <>
            <button onClick={() => window.print()} className="gf-btn-secondary !py-2 text-xs"><Download className="h-3.5 w-3.5" /> Print report</button>
            <Link to="/quiz" className="gf-btn-indigo !py-2 text-xs"><RefreshCw className="h-3.5 w-3.5" /> Retake diagnostic</Link>
          </>
        }
      />

      {/* Report header band */}
      <div className="mb-5 overflow-hidden rounded-2xl bg-navy p-6 text-white shadow-[0_18px_44px_-24px_rgba(23,37,84,0.9)] sm:p-7">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-xl">
            <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-indigo-300"><Sparkles className="h-4 w-4" /> Academic diagnostic summary</p>
            <h2 className="mt-3 text-balance text-2xl font-bold leading-snug tracking-[-0.03em] sm:text-[28px]">
              You know {counts.strong} topics well. {counts.weak} need serious work — and {counts.medium} are almost there.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-indigo-100/80">
              Your highest-priority gap is <strong className="text-white">{sorted[0].topic}</strong> at {sorted[0].scorePercent}% mastery, with {sorted[0].examFrequency} appearances in past papers. Fixing it first gives you the best return on study time.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-5 rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-xl">
            <ScoreRing value={progress.knowledgeScore ?? avgScore} size={116} stroke={9} color="#A5B4FC" label="Overall mastery" />
            <div className="space-y-2.5 text-xs">
              <div><p className="text-[10px] uppercase tracking-wider text-indigo-300">Change since attempt 1</p><p className="font-bold text-emerald-300">{attempts.length ? `${scoreChange >= 0 ? '+' : ''}${scoreChange} points` : '—'}</p></div>
              <div><p className="text-[10px] uppercase tracking-wider text-indigo-300">Exam readiness</p><p className="font-bold text-white">{attempts.length ? (avgScore >= 60 ? 'On track' : 'Needs work') : 'Not assessed'}</p></div>
              <div><p className="text-[10px] uppercase tracking-wider text-indigo-300">Next best action</p><p className="font-bold text-white">Study {sorted[0].topic}</p></div>
            </div>
          </div>
        </div>
      </div>

      {/* Summary cards */}
      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-muted">Knowledge distribution</p>
            <BarChart3 className="h-4 w-4 text-indigo-500" />
          </div>
          <div className="mt-3 flex items-end gap-4">
            <div><p className="gf-mono text-2xl font-bold text-ink">{counts.weak}</p><p className="text-[10px] text-red-600">Weak</p></div>
            <div><p className="gf-mono text-2xl font-bold text-ink">{counts.medium}</p><p className="text-[10px] text-amber-600">Medium</p></div>
            <div><p className="gf-mono text-2xl font-bold text-ink">{counts.strong}</p><p className="text-[10px] text-emerald-600">Strong</p></div>
          </div>
          <div className="mt-3 flex h-2 overflow-hidden rounded-full">
            {distribution.map((item) => <div key={item.name} style={{ width: `${(item.value / report.length) * 100}%`, backgroundColor: item.color }} />)}
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-muted">Average topic mastery</p>
            <Target className="h-4 w-4 text-indigo-500" />
          </div>
          <p className="gf-mono mt-3 text-3xl font-bold tracking-tight text-ink">{avgScore}%</p>
          <p className="mt-1 text-[11px] text-muted">Across {report.length} assessed topics</p>
          <div className="mt-3"><ProgressBar value={avgScore} className="!h-2" /></div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-muted">Exam-critical gaps</p>
            <TriangleAlert className="h-4 w-4 text-red-500" />
          </div>
          <p className="gf-mono mt-3 text-3xl font-bold tracking-tight text-red-600">{report.filter((item) => item.status === 'weak' && item.importance === 'High').length}</p>
          <p className="mt-1 text-[11px] text-muted">Weak topics with high weightage</p>
          <div className="mt-3 flex flex-wrap gap-1">
            {report.filter((item) => item.status === 'weak').slice(0, 3).map((item) => <span key={item.topic} className="gf-badge-weak">{item.topic}</span>)}
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-muted">Improvement velocity</p>
            <TrendingUp className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="gf-mono mt-3 text-3xl font-bold tracking-tight text-ink">
            {attemptScores.length ? `${scoreChange >= 0 ? '+' : ''}${scoreChange}%` : '—'}
          </p>
          <p className="mt-1 text-[11px] text-muted">
            {attemptScores.length
              ? `${firstScore}% → ${latestAttempt?.score ?? avgScore}% over ${attemptScores.length} diagnostic${attemptScores.length === 1 ? '' : 's'}`
              : 'No diagnostics yet'}
          </p>
          <div className="mt-3 flex gap-1">
            {attemptScores.slice(-8).map((value, index) => (
              <div key={index} className="flex-1 rounded-full bg-indigo-100" style={{ height: `${Math.max(6, value / 8)}px`, backgroundColor: `rgba(99,102,241,${0.3 + index * 0.2})` }} />
            ))}
          </div>
        </Card>
      </div>

      <Tabs
        className="mb-5"
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'overview', label: 'Overview' },
          { id: 'weak', label: 'Weak topics', count: counts.weak },
          { id: 'all', label: 'All topics', count: report.length },
          { id: 'actions', label: 'Action plan' },
        ]}
      />

      {tab === 'overview' && (
        <div className="grid gap-5 xl:grid-cols-[1.5fr_1fr]">
          <div>
            <SectionHeader title="Weakest topics by priority" description="Weakness weighted by exam frequency" />
            <div className="space-y-3">
              {sorted.slice(0, 4).map((item, index) => (
                <GapCard key={item.topic} item={item} rank={index + 1} expanded={!!expanded[item.topic]} onToggle={() => setExpanded((prev) => ({ ...prev, [item.topic]: !prev[item.topic] }))} />
              ))}
            </div>
          </div>
          <div className="space-y-5">
            <Card className="p-5">
              <SectionHeader title="Accuracy by topic" description="Hover a bar for exam frequency" />
              <div className="h-[330px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} layout="vertical" margin={{ left: 6, right: 20, top: 0, bottom: 0 }}>
                    <CartesianGrid stroke="#F1F5F9" horizontal={false} />
                    <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                    <YAxis type="category" dataKey="topic" width={128} tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <Tooltip cursor={{ fill: '#f8fafc' }} content={({ active, payload }) => active && payload?.length ? (
                      <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] shadow-lg">
                        <p className="font-semibold text-ink">{payload[0].payload.full}</p>
                        <p className="text-muted">Mastery: {payload[0].value}%</p>
                        <p className="text-muted">Exam frequency: {payload[0].payload.frequency}×</p>
                      </div>
                    ) : null} />
                    <Bar dataKey="score" radius={[0, 5, 5, 0]} barSize={14}>
                      {chartData.map((entry) => <Cell key={entry.topic} fill={STATUS_META[entry.status].color} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-5">
              <SectionHeader title="Distribution breakdown" description={`${report.length} topics classified`} />
              <DistributionDonut items={distribution} total={report.length} />
              <div className="mt-3 space-y-2">
                {distribution.map((item) => (
                  <div key={item.name} className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 text-muted"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: item.color }} /> {item.name}</span>
                    <span className="gf-mono font-bold text-ink">{item.value} topics · {Math.round((item.value / report.length) * 100)}%</span>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>
      )}

      {tab === 'weak' && (
        <div className="space-y-3">
          {sorted.filter((item) => item.status === 'weak').map((item, index) => (
            <GapCard key={item.topic} item={item} rank={index + 1} expanded={!!expanded[item.topic]} onToggle={() => setExpanded((prev) => ({ ...prev, [item.topic]: !prev[item.topic] }))} />
          ))}
        </div>
      )}

      {tab === 'all' && (
        <Card className="overflow-hidden p-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-5 py-3 font-semibold">Topic</th>
                  <th className="px-4 py-3 font-semibold">Subject</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Mastery</th>
                  <th className="px-4 py-3 font-semibold">Exam freq.</th>
                  <th className="px-4 py-3 font-semibold">Priority</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {sorted.map((item) => (
                  <tr key={item.topic} className="border-t border-slate-100 transition hover:bg-slate-50/60">
                    <td className="px-5 py-3.5 font-semibold text-ink">{item.topic}</td>
                    <td className="px-4 py-3.5 text-muted">{item.subject}</td>
                    <td className="px-4 py-3.5"><StatusBadge status={item.status} /></td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2"><ProgressBar value={item.scorePercent} color={item.status} className="!h-1.5 !w-20" /><span className="gf-mono font-bold" style={{ color: STATUS_META[item.status].color }}>{item.scorePercent}%</span></div>
                    </td>
                    <td className="px-4 py-3.5"><span className="font-semibold text-amber-600">{item.examFrequency}×</span></td>
                    <td className="px-4 py-3.5"><span className="gf-mono font-bold text-ink">{item.priorityScore}</span></td>
                    <td className="px-4 py-3.5"><button onClick={() => { setExpanded((prev) => ({ ...prev, [item.topic]: true })); setTab('overview'); }} className="text-indigo-600 hover:text-indigo-800"><ChevronRight className="h-4 w-4" /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === 'actions' && (
        <div className="grid gap-5 lg:grid-cols-2">
          {sorted.filter((item) => item.status !== 'strong').map((item) => (
            <Card key={item.topic} className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-bold text-ink">{item.topic}</h3><PriorityBadge priority={item.importance === 'High' ? 'High' : 'Medium'} /></div>
                  <p className="mt-1 text-[11px] text-muted">{item.subject} · {item.scorePercent}% mastery</p>
                </div>
                <Link to="/revision-plan" className="gf-icon-btn !h-8 !w-8" title="Add to revision plan"><ArrowUpRight className="h-4 w-4" /></Link>
              </div>
              <ul className="mt-4 space-y-2">
                {item.suggestedActions.map((action) => (
                  <li key={action} className="flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2 text-[11px] leading-relaxed text-slate-700"><Check className="mt-0.5 h-3 w-3 shrink-0 text-emerald-500" /> {action}</li>
                ))}
              </ul>
            </Card>
          ))}
          <Card className="flex flex-col justify-between bg-gradient-to-br from-indigo-50 to-white p-6">
            <div>
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-white text-indigo-600 shadow-sm ring-1 ring-indigo-100"><CalendarDays className="h-4 w-4" /></div>
              <h3 className="mt-4 text-lg font-bold tracking-tight text-ink">Turn this diagnosis into a plan</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">Your revision planner prioritises weak topics with high exam frequency and fits them into the time you actually have.</p>
            </div>
            <Link to="/revision-plan" className="gf-btn-indigo mt-5 w-full">Generate revision plan <ArrowRight className="h-4 w-4" /></Link>
          </Card>
        </div>
      )}

      <div className="mt-5 flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 text-[11px] leading-relaxed text-muted">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-500" />
        <p><strong className="text-slate-700">How diagnosis works:</strong> mastery combines recent and historical assessments, with more weight on recent results. Weak, high-frequency and low-confidence topics rank first; unanswered questions are tracked separately and never counted as correct. A single correct answer or one unusually good attempt cannot confirm mastery on its own.</p>
      </div>
    </div>
  );
}
