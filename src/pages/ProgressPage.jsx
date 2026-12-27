import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  BookOpenCheck,
  CalendarDays,
  CheckCircle2,
  CircleAlert,
  Flame,
  LineChart as LineChartIcon,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { getProgress, getTopicMap, isDemoMode } from '../api';
import ExamHistory from '../components/ExamHistory';
import {
  Card,
  EmptyState,
  LoadingBlock,
  PageHeader,
  ProgressBar,
  ScoreRing,
  SectionHeader,
  StatusBadge,
  formatDate,
} from '../components/ui';

const LINE_COLORS = ['#6366F1', '#10B981', '#F59E0B', '#EC4899'];

const ChartTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs shadow-lg">
      <p className="mb-1.5 font-semibold text-ink">{label}</p>
      {payload.map((item) => (
        <p key={item.name} className="flex items-center gap-2 text-muted">
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: item.color || item.fill }} />
          <span className="capitalize">{item.name}</span>
          <span className="gf-mono ml-auto font-bold text-ink">{item.value}%</span>
        </p>
      ))}
    </div>
  );
};

export default function ProgressPage() {
  const [progress, setProgress] = useState(null);
  const [history, setHistory] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isDemoMode()) getTopicMap().then((res) => setHistory(res.data)).catch(() => setHistory(null));
    getProgress()
      .then((res) => setProgress(res.data.progress))
      .catch(() => setProgress(null))
      .finally(() => setLoading(false));
  }, []);

  const derived = useMemo(() => {
    if (!progress) return null;
    const attempts = (progress.attempts || []).map((attempt) => ({
      ...attempt,
      date: attempt.date || attempt.completed_at,
      score: attempt.score ?? attempt.score_percent ?? 0,
    }));
    const trend = progress.trend || attempts.map((attempt, index) => ({ name: `Attempt ${index + 1}`, score: attempt.score }));
    const topicProgress = progress.topic_progress || {};
    const topicLines = Object.entries(topicProgress).map(([topic, scores], index) => ({
      topic,
      color: LINE_COLORS[index % LINE_COLORS.length],
      scores,
    }));
    const lineData = attempts.map((attempt, index) => {
      const point = { name: `Attempt ${index + 1}` };
      topicLines.forEach((line) => {
        const row = line.scores.find((s) => s.attempt_id != null ? s.attempt_id === attempt.id : s.attempt === index + 1);
        point[line.topic] = row?.score ?? row?.score_percent ?? null;
      });
      return point;
    });
    const bars = Object.entries(topicProgress).map(([topic, scores]) => {
      const first = scores[0]?.score ?? scores[0]?.score_percent ?? 0;
      const latest = scores.at(-1)?.score ?? scores.at(-1)?.score_percent ?? 0;
      return { topic: topic.length > 20 ? `${topic.slice(0, 18)}…` : topic, full: topic, first, latest, gain: latest - first };
    });
    return { attempts, trend, topicLines, lineData, bars };
  }, [progress]);

  if (loading) return <div><PageHeader title="Progress analytics" subtitle="Loading your improvement data…" /><LoadingBlock rows={3} /></div>;

  if (!progress || !derived) {
    return (
      <div>
        <PageHeader title="Progress analytics" subtitle="Track how your knowledge changes over time." />
        <EmptyState icon={LineChartIcon} title="No progress data yet" description="Take two or more diagnostics to see your improvement curve." action={<Link to="/quiz" className="gf-btn-indigo">Start a diagnostic</Link>} />
      </div>
    );
  }

  const overall = progress.overall || {};
  const score = overall.knowledgeScore ?? 0;
  const first = derived.attempts[0]?.score ?? score;
  const gain = score - first;
  const mastered = progress.masteredTopics || [];
  const needsRevision = progress.needsRevision || [];

  return (
    <div>
      <PageHeader
        kicker="Improvement dashboard"
        title="Progress analytics"
        subtitle="See how your knowledge score moves across diagnostics — and which topics are actually improving."
        actions={<Link to="/quiz" className="gf-btn-indigo !py-2 text-xs"><Target className="h-3.5 w-3.5" /> New diagnostic</Link>}
      />

      <div className="mb-5 grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Card className="flex items-center gap-3 p-5">
          <ScoreRing value={score} size={68} stroke={7} color="#6366F1" />
          <div><p className="text-[11px] font-semibold text-muted">Current knowledge</p><p className="gf-mono text-xl font-bold text-ink">{score}%</p><p className="text-[10px] text-emerald-600">+{gain} pts since start</p></div>
        </Card>
        <Card className="p-5">
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100"><TrendingUp className="h-4 w-4" /></div>
          <p className="gf-mono mt-3 text-2xl font-bold text-ink">+{gain}%</p>
          <p className="text-[11px] text-muted">Overall improvement</p>
          <p className="mt-1 text-[10px] text-slate-400">{first}% → {score}% in {derived.attempts.length} attempt{derived.attempts.length === 1 ? '' : 's'}</p>
        </Card>
        <Card className="p-5">
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100"><BookOpenCheck className="h-4 w-4" /></div>
          <p className="gf-mono mt-3 text-2xl font-bold text-ink">{mastered.length}</p>
          <p className="text-[11px] text-muted">Topics mastered</p>
          <div className="mt-1 flex flex-wrap gap-1">{mastered.slice(0, 2).map((topic) => <span key={topic} className="text-[10px] font-medium text-emerald-600">{topic}</span>)}</div>
        </Card>
        <Card className="p-5">
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-amber-50 text-amber-600 ring-1 ring-amber-100"><Flame className="h-4 w-4" /></div>
          <p className="gf-mono mt-3 text-2xl font-bold text-ink">12 days</p>
          <p className="text-[11px] text-muted">Current study streak</p>
          <p className="mt-1 text-[10px] text-slate-400">Longest: 18 days</p>
        </Card>
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.45fr_1fr]">
        <Card className="p-5 sm:p-6">
          <SectionHeader title="Knowledge score over time" description="Overall mastery across completed diagnostics" action={<span className="gf-badge-strong"><TrendingUp className="h-3 w-3" /> Upward trend</span>} />
          <div className="h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={derived.trend} margin={{ top: 10, right: 10, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="scoreFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#6366F1" stopOpacity={0.28} />
                    <stop offset="100%" stopColor="#6366F1" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#F1F5F9" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                <Tooltip content={<ChartTooltip />} />
                <Area type="monotone" dataKey="score" name="Knowledge score" stroke="#6366F1" strokeWidth={3} fill="url(#scoreFill)" dot={{ r: 5, fill: '#fff', stroke: '#6366F1', strokeWidth: 2 }} activeDot={{ r: 7 }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 flex flex-wrap gap-4 border-t border-slate-100 pt-3 text-[11px] text-muted">
            <span>Baseline <strong className="text-ink">{first}%</strong></span>
            <span>Current <strong className="text-ink">{score}%</strong></span>
            <span>Average gain / attempt <strong className="text-ink">+{Math.round(gain / 3)} pts</strong></span>
          </div>
        </Card>

        <Card className="p-5 sm:p-6">
          <SectionHeader title="Topic-wise improvement" description="Score changes across attempts" />
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={derived.lineData} margin={{ top: 10, right: 12, left: -20, bottom: 0 }}>
                <CartesianGrid stroke="#F1F5F9" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                <Tooltip content={<ChartTooltip />} />
                {derived.topicLines.map((line) => (
                  <Line key={line.topic} type="monotone" dataKey={line.topic} stroke={line.color} strokeWidth={2.4} dot={{ r: 3 }} connectNulls />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 border-t border-slate-100 pt-3">
            {derived.topicLines.map((line) => (
              <span key={line.topic} className="flex items-center gap-1.5 text-[10px] text-muted"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: line.color }} /> {line.topic}</span>
            ))}
          </div>
        </Card>
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[1.45fr_1fr]">
        <Card className="p-5 sm:p-6">
          <SectionHeader title="Accuracy comparison by topic" description="First diagnostic versus latest" />
          <div className="h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={derived.bars} margin={{ top: 10, right: 10, left: 0, bottom: 0 }} barGap={4}>
                <CartesianGrid stroke="#F1F5F9" vertical={false} />
                <XAxis dataKey="topic" tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} interval={0} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                <Tooltip content={<ChartTooltip />} cursor={{ fill: '#f8fafc' }} />
                <Legend wrapperStyle={{ fontSize: 11, paddingTop: 8 }} />
                <Bar dataKey="first" name="Attempt 1" fill="#CBD5E1" radius={[5, 5, 0, 0]} barSize={18} />
                <Bar dataKey="latest" name="Latest" radius={[5, 5, 0, 0]} barSize={18}>
                  {derived.bars.map((bar) => <Cell key={bar.topic} fill={bar.gain >= 20 ? '#10B981' : bar.gain >= 8 ? '#6366F1' : '#F59E0B'} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <div className="space-y-5">
          <Card className="p-5">
            <SectionHeader title="Topics mastered" description="Consistently strong performance" />
            <div className="space-y-2">
              {mastered.map((topic) => (
                <div key={topic} className="flex items-center gap-3 rounded-xl border border-emerald-100 bg-emerald-50/50 p-3">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span className="flex-1 text-xs font-semibold text-ink">{topic}</span>
                  <StatusBadge status="strong" />
                </div>
              ))}
            </div>
          </Card>
          <Card className="p-5">
            <SectionHeader title="Needs further revision" description="Still below 40% mastery" />
            <div className="space-y-2">
              {needsRevision.map((topic) => (
                <div key={topic} className="flex items-center gap-3 rounded-xl border border-red-100 bg-red-50/50 p-3">
                  <CircleAlert className="h-4 w-4 shrink-0 text-red-500" />
                  <span className="flex-1 text-xs font-semibold text-ink">{topic}</span>
                  <StatusBadge status="weak" />
                </div>
              ))}
            </div>
            <Link to="/revision-plan" className="gf-btn-secondary mt-4 w-full !py-2 text-xs">Open revision plan <ArrowRight className="h-3.5 w-3.5" /></Link>
          </Card>
        </div>
      </div>

      <Card className="mt-5 overflow-hidden p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="gf-heading">Quiz attempt history</h2>
            <p className="mt-0.5 text-xs text-muted">Every diagnostic, with score movement</p>
          </div>
          <span className="gf-badge-indigo"><CalendarDays className="h-3 w-3" /> {derived.attempts.length} attempts</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-5 py-3 font-semibold">Attempt</th>
                <th className="px-4 py-3 font-semibold">Date</th>
                <th className="px-4 py-3 font-semibold">Focus</th>
                <th className="px-4 py-3 font-semibold">Accuracy</th>
                <th className="px-4 py-3 font-semibold">Score</th>
                <th className="px-4 py-3 font-semibold">Change</th>
              </tr>
            </thead>
            <tbody>
              {derived.attempts.slice(0, 6).map((attempt, index) => {
                const previous = derived.attempts[index + 1];
                const delta = previous ? attempt.score - previous.score : 0;
                return (
                  <tr key={attempt.id} className="border-t border-slate-100 transition hover:bg-slate-50/60">
                    <td className="px-5 py-3.5 font-semibold text-ink">{attempt.label || `Diagnostic ${attempt.id}`}</td>
                    <td className="px-4 py-3.5 text-muted">{formatDate(attempt.date, { year: undefined })}</td>
                    <td className="px-4 py-3.5 text-muted">{attempt.focus || 'Mixed topics'}</td>
                    <td className="px-4 py-3.5"><span className="gf-mono text-slate-600">{attempt.correct}/{attempt.total}</span></td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2"><ProgressBar value={attempt.score} color={attempt.score >= 60 ? 'strong' : attempt.score >= 40 ? 'medium' : 'weak'} className="!h-1.5 !w-20" /><span className="gf-mono font-bold text-ink">{attempt.score}%</span></div>
                    </td>
                    <td className="px-4 py-3.5">
                      {delta > 0 ? <span className="gf-badge-strong">+{delta} pts</span> : <span className="gf-badge-neutral">Baseline</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {!!history?.questions?.length && <ExamHistory data={history} />}
      <div className="mt-5 flex items-start gap-3 rounded-xl border border-indigo-200 bg-gradient-to-br from-indigo-50 to-white p-4">
        <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
        <div>
          <p className="text-xs font-bold text-ink">You're learning, not just testing.</p>
          <p className="mt-1 text-[11px] leading-relaxed text-muted">
            Your score has risen {gain} points since the first diagnostic. Reassessment after each revision sprint keeps this curve moving upward.
          </p>
        </div>
      </div>
    </div>
  );
}
