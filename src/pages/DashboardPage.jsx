import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  BookOpenCheck,
  CalendarDays,
  Check,
  ChevronRight,
  CircleCheck,
  Clock3,
  FileUp,
  Flame,
  Play,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react';
import {
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
} from 'recharts';
import {
  getCompletedTasks,
  getGapReport,
  getMaterials,
  getProgress,
  getRevisionPlan,
  getTopicMap,
} from '../api';
import { useAuth } from '../contexts/AuthContext';
import {
  Card,
  LoadingBlock,
  PageHeader,
  ProgressBar,
  ScoreRing,
  SectionHeader,
  StatusBadge,
  StatCard,
  STATUS_META,
} from '../components/ui';

const countNodes = (nodes) => nodes.reduce((total, node) => (
  total + 1 + (node.children ? countNodes(node.children) : 0)
), 0);

function ChartTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const item = payload[0].payload;
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
      <p className="font-semibold text-ink">{item.name}</p>
      <p className="text-muted">{item.value} topics</p>
    </div>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [completed, setCompleted] = useState({});

  useEffect(() => {
    let mounted = true;
    Promise.all([
      getMaterials().catch(() => ({ data: { materials: [] } })),
      getTopicMap().catch(() => ({ data: { topics: [] } })),
      getProgress().catch(() => ({ data: { progress: {} } })),
      getGapReport().catch(() => ({ data: { gap_report: [] } })),
      getRevisionPlan().catch(() => ({ data: { plan: null } })),
      getCompletedTasks().catch(() => ({ data: { completed: {} } })),
    ]).then(([materials, topics, progress, report, plan, tasks]) => {
      if (!mounted) return;
      setData({
        materials: materials.data.materials || [],
        topics: topics.data.topics || [],
        progress: progress.data.progress || {},
        report: report.data.gap_report || [],
        plan: plan.data.plan,
        completed: tasks.data.completed || {},
      });
      setCompleted(tasks.data.completed || {});
    });
    return () => { mounted = false; };
  }, []);

  const distribution = useMemo(() => {
    const report = data?.report || [];
    return [
      { name: 'Weak', value: report.filter((r) => r.status === 'weak').length, color: STATUS_META.weak.color },
      { name: 'Medium', value: report.filter((r) => r.status === 'medium').length, color: STATUS_META.medium.color },
      { name: 'Strong', value: report.filter((r) => r.status === 'strong').length, color: STATUS_META.strong.color },
    ].filter((item) => item.value > 0);
  }, [data]);

  if (!data) {
    return (
      <div>
        <PageHeader title="Loading your overview…" subtitle="Preparing your diagnostic summary…" />
        <LoadingBlock />
      </div>
    );
  }

  const firstName = (user?.name || user?.fullName || user?.username || 'there').split(' ')[0];
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const { progress, report, plan, materials, topics } = data;
  const attempts = (progress.attempts || []).map((attempt) => ({
    ...attempt,
    label: attempt.label || `Diagnostic ${attempt.id}`,
    date: attempt.date || attempt.completed_at,
    score: attempt.score ?? attempt.score_percent ?? 0,
    correct: attempt.correct ?? attempt.correct_answers ?? 0,
    total: attempt.total ?? attempt.total_questions ?? 0,
  }));
  const weakTopics = report.filter((r) => r.status === 'weak');
  const topGaps = [...report].sort((a, b) => b.priorityScore - a.priorityScore).slice(0, 3);
  const tasks = plan?.days?.flatMap((day) => day.sessions.map((session) => ({ ...session, day: day.day, date: day.date }))) || [];
  const upcoming = tasks.slice(0, 4);
  const latestScore = attempts.length ? attempts[attempts.length - 1].score : 0;
  const score = progress.knowledgeScore ?? progress.overall?.knowledgeScore ?? latestScore;
  const firstScore = attempts.length ? attempts[0].score : score;
  const scoreDelta = score - firstScore;
  const totalTopics = countNodes(topics) || progress.totalTopics || progress.overall?.total_topics || 0;
  const streak = progress.streak || 0;

  return (
    <div>
      <PageHeader
        kicker="Student overview"
        title={`${greeting}, ${firstName}!`}
        subtitle={`You have ${weakTopics.length} knowledge gap${weakTopics.length === 1 ? '' : 's'} to close. Here's where to focus today.`}
        actions={
          <>
            <Link to="/upload" className="gf-btn-secondary"><FileUp className="h-4 w-4" /> Upload material</Link>
            <Link to="/quiz" className="gf-btn-indigo"><Play className="h-4 w-4 fill-current" /> Start diagnostic test</Link>
          </>
        }
      />

      {/* Hero */}
      <div className="mb-6 grid gap-4 lg:grid-cols-[1.65fr_1fr]">
        <div className="relative overflow-hidden rounded-2xl bg-navy p-6 text-white shadow-[0_18px_44px_-24px_rgba(23,37,84,0.9)] sm:p-7">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_80%_10%,rgba(99,102,241,0.65),transparent_50%)]" />
          <div className="absolute -right-16 -top-20 h-64 w-64 rounded-full border border-white/10" />
          <div className="absolute -right-4 -top-10 h-44 w-44 rounded-full border border-white/10" />
          <div className="relative flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="max-w-lg">
              <div className="mb-3 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.15em] text-indigo-300">
                <Sparkles className="h-4 w-4" /> Your next best move
              </div>
              <h2 className="text-balance text-[22px] font-bold leading-snug tracking-[-0.03em] sm:text-[26px]">
                Start with {topGaps[0]?.topic || 'your weakest topic'}.
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-indigo-100/80">
                {topGaps[0]?.reason || 'Take a diagnostic to uncover your highest-priority gaps.'}
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                <button onClick={() => navigate('/gap-report')} className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-navy shadow-sm transition hover:bg-indigo-50">
                  View gap report <ArrowRight className="h-3.5 w-3.5" />
                </button>
                <button onClick={() => navigate('/revision-plan')} className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-xs font-bold text-white backdrop-blur transition hover:bg-white/20">
                  Open revision plan
                </button>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-4 rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-xl">
              <ScoreRing value={score} size={112} stroke={9} color="#A5B4FC" label="Mastery" />
              <div className="space-y-2 text-xs">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-indigo-300">Since first test</p>
                  <p className="flex items-center gap-1 font-bold text-white"><TrendingUp className="h-3.5 w-3.5 text-emerald-300" /> {attempts.length ? `${scoreDelta >= 0 ? '+' : ''}${scoreDelta} points` : '—'}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-indigo-300">Exam readiness</p>
                  <p className="font-bold text-white">{attempts.length ? (score >= 60 ? 'On track' : 'Needs work') : 'Not assessed'}</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        <Card className="flex flex-col justify-between p-6">
          <div className="flex items-start justify-between">
            <div>
              <p className="gf-kicker">Diagnostic progress</p>
              <h3 className="mt-1.5 text-sm font-semibold text-ink">You're improving every attempt</h3>
            </div>
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100">
              <CircleCheck className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-5 space-y-3.5">
            {(progress.trend || []).slice(-4).map((point, index, list) => (
              <div key={point.name} className="flex items-center gap-3">
                <span className="w-16 shrink-0 text-[11px] font-medium text-slate-500">{point.name}</span>
                <ProgressBar value={point.score} className="!h-1.5" />
                <span className="gf-mono w-9 text-right text-[11px] font-bold text-ink">{point.score}%</span>
                {index === list.length - 1 && <span className="rounded-full bg-emerald-50 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700">Latest</span>}
              </div>
            ))}
          </div>
          <Link to="/progress" className="mt-5 flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-800">
            See full progress analytics <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </Card>
      </div>

      {/* Stats */}
      <div className="mb-7 grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatCard label="Topics analyzed" value={totalTopics} icon={BookOpenCheck} tone="indigo" hint={`${materials.length} sources indexed`} />
        <StatCard
          label="Knowledge score"
          value={score}
          suffix="%"
          delta={attempts.length ? `${scoreDelta >= 0 ? '+' : ''}${scoreDelta} pts` : undefined}
          icon={Target}
          tone="emerald"
          hint={`Across ${attempts.length} diagnostic${attempts.length === 1 ? '' : 's'}`}
        />
        <StatCard label="Topics to improve" value={weakTopics.length} icon={TrendingUp} tone="red" hint="High exam priority" />
        <StatCard label="Study streak" value={streak} suffix="days" icon={Flame} tone="amber" hint="Keep it going!" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.55fr_1fr]">
        {/* Left column */}
        <div className="space-y-6">
          <Card className="p-6">
            <SectionHeader
              title="Knowledge distribution"
              description="Current classification across all assessed topics"
              action={<Link to="/gap-report" className="flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-800">Detailed report <ChevronRight className="h-3.5 w-3.5" /></Link>}
            />
            <div className="flex flex-col items-center gap-6 sm:flex-row">
              <div className="relative h-[190px] w-full max-w-[230px] shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={distribution}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={62}
                      outerRadius={84}
                      paddingAngle={4}
                      stroke="none"
                    >
                      {distribution.map((entry) => <Cell key={entry.name} fill={entry.color} />)}
                    </Pie>
                    <Tooltip content={<ChartTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="gf-mono text-2xl font-bold text-ink">{report.length}</span>
                  <span className="text-[10px] font-medium text-slate-400">assessed</span>
                </div>
              </div>
              <div className="grid w-full grid-cols-3 gap-2 sm:grid-cols-1">
                {distribution.map((item) => (
                  <div key={item.name} className="flex items-center gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: item.color }} />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-ink">{item.name}</p>
                      <p className="gf-mono text-lg font-bold leading-tight text-ink">{item.value}</p>
                    </div>
                    <span className="ml-auto text-[10px] text-slate-400">
                      {Math.round((item.value / (report.length || 1)) * 100)}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </Card>

          <Card className="p-6">
            <SectionHeader
              title="Your biggest knowledge gaps"
              description="Ranked by weakness and exam importance"
              action={<Link to="/gap-report" className="flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-800">View all <ChevronRight className="h-3.5 w-3.5" /></Link>}
            />
            <div className="space-y-3">
              {topGaps.map((item, index) => (
                <Link
                  key={item.topic}
                  to="/gap-report"
                  className="group flex flex-col gap-3 rounded-xl border border-slate-200/80 bg-white p-4 transition hover:border-indigo-200 hover:bg-indigo-50/20 sm:flex-row sm:items-center"
                >
                  <div className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg text-xs font-bold ${index === 0 ? 'bg-red-50 text-red-600 ring-1 ring-red-200' : 'bg-slate-100 text-slate-600'}`}>
                    #{index + 1}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-ink">{item.topic}</h3>
                      <StatusBadge status={item.status} />
                      <span className="text-[10px] font-medium text-slate-400">{item.subject}</span>
                    </div>
                    <p className="mt-1 line-clamp-1 text-xs text-muted">{item.reason}</p>
                    <div className="mt-2.5 flex items-center gap-3">
                      <ProgressBar value={item.scorePercent} color={item.status} className="!h-1.5" />
                      <span className="gf-mono shrink-0 text-xs font-bold" style={{ color: STATUS_META[item.status].color }}>{item.scorePercent}%</span>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-3 sm:w-[130px] sm:flex-col sm:items-end sm:gap-1">
                    <span className="text-[10px] font-medium text-slate-400">Exam frequency</span>
                    <span className="text-xs font-bold text-ink">{item.examFrequency}× in past papers</span>
                  </div>
                  <ArrowRight className="hidden h-4 w-4 shrink-0 text-slate-300 transition group-hover:text-indigo-500 sm:block" />
                </Link>
              ))}
            </div>
          </Card>

          <Card className="p-6">
            <SectionHeader
              title="Recent diagnostic attempts"
              description="Your latest assessments and score movement"
              action={<Link to="/quiz" className="text-xs font-semibold text-indigo-600 hover:text-indigo-800">Take a new test</Link>}
            />
            <div className="overflow-hidden rounded-xl border border-slate-100">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Attempt</th>
                    <th className="hidden px-4 py-2.5 font-semibold sm:table-cell">Date</th>
                    <th className="px-4 py-2.5 font-semibold">Score</th>
                    <th className="hidden px-4 py-2.5 font-semibold md:table-cell">Correct</th>
                    <th className="px-4 py-2.5" />
                  </tr>
                </thead>
                <tbody>
                  {attempts.slice(0, 4).map((attempt) => (
                    <tr key={attempt.id} className="border-t border-slate-100">
                      <td className="px-4 py-3 font-semibold text-ink">{attempt.label || `Diagnostic ${attempt.id}`}</td>
                      <td className="hidden px-4 py-3 text-muted sm:table-cell">{new Date(attempt.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</td>
                      <td className="px-4 py-3">
                        <span className={`gf-mono font-bold ${attempt.score >= 60 ? 'text-emerald-600' : attempt.score >= 40 ? 'text-amber-600' : 'text-red-600'}`}>{attempt.score}%</span>
                      </td>
                      <td className="hidden px-4 py-3 text-muted md:table-cell">{attempt.correct}/{attempt.total}</td>
                      <td className="px-4 py-3 text-right"><Link to="/progress" className="text-indigo-600 hover:text-indigo-800"><ArrowUpRight className="h-3.5 w-3.5" /></Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>

        {/* Right column */}
        <div className="space-y-6">
          <Card className="p-6">
            <SectionHeader
              title="Upcoming revision tasks"
              description={`${Math.round((plan?.totalHours || 7.5) * 60)} minutes planned`}
              action={<Link to="/revision-plan" className="text-xs font-semibold text-indigo-600 hover:text-indigo-800">Plan</Link>}
            />
            <div className="space-y-2.5">
              {upcoming.map((task) => {
                const key = `${task.day}-${task.topic}`;
                const done = completed[key];
                return (
                  <div key={key} className={`flex items-start gap-3 rounded-xl border p-3 transition ${done ? 'border-emerald-200 bg-emerald-50/50' : 'border-slate-100 bg-slate-50/60'}`}>
                    <div className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md border ${done ? 'border-emerald-500 bg-emerald-500 text-white' : 'border-slate-300 bg-white'}`}>
                      {done && <Check className="h-3 w-3" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className={`text-xs font-semibold ${done ? 'text-emerald-800 line-through' : 'text-ink'}`}>{task.topic}</p>
                      <p className="mt-0.5 line-clamp-1 text-[11px] text-muted">{task.activity}</p>
                      <div className="mt-1.5 flex items-center gap-2 text-[10px] text-slate-400">
                        <span className="flex items-center gap-1"><CalendarDays className="h-3 w-3" /> Day {task.day}</span>
                        <span className="flex items-center gap-1"><Clock3 className="h-3 w-3" /> {task.duration} min</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            <Link to="/revision-plan" className="gf-btn-secondary mt-4 w-full !py-2 text-xs">Open full schedule <ArrowRight className="h-3.5 w-3.5" /></Link>
          </Card>

          <Card className="overflow-hidden p-0">
            <div className="border-b border-slate-100 bg-gradient-to-r from-indigo-50/70 to-white p-5">
              <p className="gf-kicker">Your learning loop</p>
              <h3 className="mt-1 text-sm font-semibold text-ink">Five steps, one clear path</h3>
            </div>
            <div className="p-5">
              {[
                { label: 'Material uploaded', done: materials.length > 0, to: '/upload' },
                { label: 'Topic map built', done: topics.length > 0, to: '/topic-map' },
                { label: 'Diagnostic completed', done: attempts.length > 0, to: '/quiz' },
                { label: 'Gap report reviewed', done: report.length > 0, to: '/gap-report' },
                { label: 'Revision plan active', done: !!plan, to: '/revision-plan' },
              ].map((step) => (
                <Link key={step.label} to={step.to} className="flex items-center gap-3 py-2.5">
                  <span className={`grid h-5 w-5 place-items-center rounded-full ${step.done ? 'bg-emerald-500 text-white' : 'border border-slate-300 bg-white'}`}>
                    {step.done ? <Check className="h-3 w-3" /> : <span className="h-1.5 w-1.5 rounded-full bg-slate-300" />}
                  </span>
                  <span className={`flex-1 text-xs ${step.done ? 'font-medium text-slate-500' : 'font-semibold text-ink'}`}>{step.label}</span>
                  <ChevronRight className="h-3.5 w-3.5 text-slate-300" />
                </Link>
              ))}
            </div>
          </Card>

          <div className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50 via-white to-white p-5">
            <div className="flex items-start gap-3">
              <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white text-indigo-600 shadow-sm ring-1 ring-indigo-100">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-ink">Ask about a gap</h3>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  Get explanations grounded only in your uploaded notes, with page-level citations.
                </p>
                <Link to="/explain" className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:text-indigo-800">
                  Open AI study assistant <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
