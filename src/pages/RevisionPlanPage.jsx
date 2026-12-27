import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  CalendarCheck2,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock3,
  Flame,
  Lightbulb,
  Loader2,
  RefreshCw,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react';
import { createRevisionPlan, getCompletedTasks, getGapReport, getRevisionPlan, toggleTask } from '../api';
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
  Toast,
} from '../components/ui';

export default function RevisionPlanPage() {
  const [plan, setPlan] = useState(null);
  const [completed, setCompleted] = useState({});
  const [report, setReport] = useState([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [days, setDays] = useState(5);
  const [hours, setHours] = useState(1.5);
  const [toast, setToast] = useState(null);

  useEffect(() => {
    Promise.all([
      getRevisionPlan().catch(() => ({ data: { plan: null } })),
      getCompletedTasks().catch(() => ({ data: { completed: {} } })),
      getGapReport().catch(() => ({ data: { gap_report: [] } })),
    ]).then(([planRes, tasksRes, reportRes]) => {
      setPlan(planRes.data.plan);
      setCompleted(tasksRes.data.completed || {});
      setReport(reportRes.data.gap_report || []);
    }).finally(() => setLoading(false));
  }, []);

  const regenerate = async () => {
    setGenerating(true);
    try {
      const res = await createRevisionPlan(days, hours);
      setPlan(res.data.plan);
      setCompleted({});
      setToast({ tone: 'success', message: 'Plan regenerated from your latest diagnostic.' });
    } catch (err) {
      setToast({ tone: 'error', message: err.response?.data?.error || 'Could not regenerate the plan.' });
    } finally {
      setGenerating(false);
    }
  };

  const toggle = async (key, next) => {
    setCompleted((prev) => ({ ...prev, [key]: next }));
    await toggleTask(key, next).catch(() => {});
  };

  const sessions = useMemo(() => plan?.days?.flatMap((day) => day.sessions.map((session, index) => ({ ...session, day: day.day, date: day.date, key: `${day.day}-${index}-${session.topic}` }))) || [], [plan]);
  const doneCount = sessions.filter((session) => completed[session.key]).length;
  const progressPercent = sessions.length ? Math.round((doneCount / sessions.length) * 100) : 0;
  const totalMinutes = sessions.reduce((sum, session) => sum + session.duration, 0);
  const doneMinutes = sessions.filter((session) => completed[session.key]).reduce((sum, session) => sum + session.duration, 0);

  if (loading) return <div><PageHeader title="Revision plan" subtitle="Building your personalised schedule…" /><LoadingBlock rows={3} /></div>;

  return (
    <div>
      <PageHeader
        kicker="Personalised planner"
        title="Revision plan"
        subtitle="A day-by-day plan that puts your weakest, highest-frequency topics first — and adapts when your diagnosis changes."
        actions={<Link to="/gap-report" className="gf-btn-secondary !py-2 text-xs"><Target className="h-3.5 w-3.5" /> Base it on my gaps</Link>}
      />

      {!plan ? (
        <EmptyState icon={CalendarDays} title="No plan yet" description="Check your level first, then generate a revision plan tailored to your gaps." action={<button onClick={regenerate} className="gf-btn-indigo">Generate plan</button>} />
      ) : (
        <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
          <div className="space-y-5">
            <Card className="overflow-hidden p-0">
              <div className="flex flex-col gap-4 border-b border-slate-100 bg-gradient-to-r from-indigo-50/70 to-white p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-navy text-white"><Sparkles className="h-4 w-4" /></div>
                  <div>
                    <h2 className="text-sm font-bold text-ink">Your {plan.availableDays || days}-day study sprint</h2>
                    <p className="mt-1 max-w-xl text-xs leading-relaxed text-muted">{plan.summary}</p>
                    {plan.source && (
                      <p className="mt-1.5 text-[10px] text-slate-400">
                        {plan.source === 'gemini' ? 'AI-assisted schedule' : 'Evidence-based schedule'} ·
                        {' '}{plan.dailyMinutes || Math.round((plan.totalHours || days * hours) / (plan.availableDays || days) * 60)} min/day limit
                        {plan.updatedAfterAttemptId ? ' · updated after latest diagnostic' : ''}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 gap-2">
                  <span className="gf-badge-indigo"><CalendarDays className="h-3 w-3" /> {plan.availableDays || days} days</span>
                  <span className="gf-badge-neutral"><Clock3 className="h-3 w-3" /> {plan.totalHours || (days * hours)}h total</span>
                </div>
              </div>
              <div className="grid grid-cols-3 divide-x divide-slate-100">
                {[
                  { label: 'Sessions', value: sessions.length, icon: BookOpen },
                  { label: 'Completed', value: doneCount, icon: CheckCircle2 },
                  { label: 'Time remaining', value: `${Math.max(0, Math.round((totalMinutes - doneMinutes) / 60 * 10) / 10)}h`, icon: Clock3 },
                ].map((stat) => (
                  <div key={stat.label} className="flex items-center gap-2 px-4 py-3.5">
                    <stat.icon className="h-4 w-4 shrink-0 text-indigo-500" />
                    <div><p className="gf-mono text-sm font-bold text-ink">{stat.value}</p><p className="text-[10px] text-slate-400">{stat.label}</p></div>
                  </div>
                ))}
              </div>
            </Card>

            <SectionHeader title="Daily schedule" description="Check off each session as you complete it" />
            <div className="space-y-4">
              {(plan.days || []).map((day, dayIndex) => {
                const dayMinutes = day.sessions.reduce((sum, session) => sum + session.duration, 0);
                const dayDone = day.sessions.filter((_, index) => completed[`${day.day}-${index}-${day.sessions[index].topic}`]).length;
                return (
                  <Card key={day.day || dayIndex} className="overflow-hidden p-0">
                    <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 bg-slate-50/60 px-5 py-3.5">
                      <div className="grid h-8 w-8 place-items-center rounded-lg bg-white text-[11px] font-bold text-indigo-600 shadow-sm ring-1 ring-slate-200">D{day.day}</div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-ink">{day.date || `Day ${day.day}`} · {day.focus}</p>
                        <p className="text-[10px] text-muted">{day.sessions.length} sessions · {dayMinutes} minutes</p>
                      </div>
                      {dayDone === day.sessions.length ? <StatusBadge status="strong" label="Day complete" /> : <span className="gf-badge-neutral">{dayDone}/{day.sessions.length} done</span>}
                    </div>
                    <div className="divide-y divide-slate-100">
                      {day.sessions.map((session, index) => {
                        const key = `${day.day}-${index}-${session.topic}`;
                        const done = !!completed[key];
                        return (
                          <div key={key} className={`flex items-start gap-3 px-5 py-4 transition ${done ? 'bg-emerald-50/30' : ''}`}>
                            <button
                              onClick={() => toggle(key, !done)}
                              className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md border transition ${done ? 'border-emerald-500 bg-emerald-500 text-white' : 'border-slate-300 bg-white hover:border-indigo-400'}`}
                              aria-label={done ? 'Mark incomplete' : 'Mark complete'}
                            >
                              {done && <Check className="h-3 w-3" />}
                            </button>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className={`text-[13px] font-semibold ${done ? 'text-slate-500 line-through' : 'text-ink'}`}>{session.topic}</p>
                                <PriorityBadge priority={session.priority} />
                                {session.type === 'reassessment' && <span className="gf-badge bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200">Reassessment</span>}
                              </div>
                              <p className="mt-1 text-[11px] leading-relaxed text-muted">{session.activity}</p>
                            </div>
                            <span className="gf-mono shrink-0 rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-600">{session.duration} min</span>
                          </div>
                        );
                      })}
                    </div>
                  </Card>
                );
              })}
            </div>

            {plan.tips?.length > 0 && (
              <Card className="p-5">
                <SectionHeader title="Study tips for this sprint" description="Small habits that make the plan stick" />
                <div className="grid gap-2 sm:grid-cols-3">
                  {plan.tips.map((tip) => (
                    <div key={tip} className="flex items-start gap-2 rounded-xl bg-amber-50/60 p-3 text-[11px] leading-relaxed text-amber-900 ring-1 ring-amber-100">
                      <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" /> {tip}
                    </div>
                  ))}
                </div>
              </Card>
            )}
          </div>

          <div className="space-y-5">
            <Card className="p-5">
              <SectionHeader title="Plan progress" description="Your completion across the sprint" />
              <div className="flex flex-col items-center gap-5 sm:flex-row xl:flex-col">
                <ScoreRing value={progressPercent} size={132} stroke={10} color="#6366F1" label="completed" />
                <div className="w-full space-y-2.5">
                  <div className="flex items-center justify-between text-xs"><span className="text-muted">Sessions</span><span className="gf-mono font-bold text-ink">{doneCount}/{sessions.length}</span></div>
                  <ProgressBar value={progressPercent} className="!h-2" />
                  <div className="flex items-center justify-between text-xs"><span className="text-muted">Study time logged</span><span className="gf-mono font-bold text-ink">{Math.round(doneMinutes)}/{totalMinutes} min</span></div>
                  <ProgressBar value={totalMinutes ? (doneMinutes / totalMinutes) * 100 : 0} className="!h-2" color="strong" />
                </div>
              </div>
            </Card>

            <Card className="p-5">
              <SectionHeader title="Plan settings" description="Adjust the time you have available" />
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="gf-label" htmlFor="days">Days available</label>
                  <input id="days" type="number" min="1" max="14" value={days} onChange={(event) => setDays(Math.max(1, Math.min(14, Number(event.target.value) || 1)))} className="gf-input" />
                </div>
                <div>
                  <label className="gf-label" htmlFor="hours">Hours / day</label>
                  <input id="hours" type="number" min="0.5" max="6" step="0.5" value={hours} onChange={(event) => setHours(Math.max(0.5, Math.min(6, Number(event.target.value) || 0.5)))} className="gf-input" />
                </div>
              </div>
              <button onClick={regenerate} disabled={generating} className="gf-btn-indigo mt-4 w-full !py-2.5 text-xs">
                {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                {generating ? 'Rebuilding plan…' : 'Regenerate plan'}
              </button>
              <p className="mt-2 text-center text-[10px] text-slate-400">Uses your latest diagnostic results</p>
            </Card>

            <Card className="p-5">
              <SectionHeader title="Priority topics" description="Why these came first" />
              <div className="space-y-2">
                {report.filter((item) => item.status !== 'strong').slice(0, 5).map((item) => (
                  <div key={item.topic} className="flex items-center gap-3 rounded-xl border border-slate-100 bg-slate-50/60 p-3">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${item.status === 'weak' ? 'bg-red-500' : 'bg-amber-500'}`} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-ink">{item.topic}</p>
                      <p className="text-[10px] text-slate-400">{item.examFrequency}× in exams · {item.scorePercent}% mastery · {item.confidence || 'low'} confidence</p>
                    </div>
                    <span className="gf-mono text-xs font-bold" style={{ color: item.status === 'weak' ? '#EF4444' : '#F59E0B' }}>{item.priorityScore}</span>
                  </div>
                ))}
              </div>
              <Link to="/gap-report" className="mt-4 flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-800">See diagnosis details <ArrowRight className="h-3.5 w-3.5" /></Link>
            </Card>

            <div className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-white p-5">
              <div className="flex items-start gap-3">
                <Flame className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <div>
                  <p className="text-xs font-bold text-ink">12-day streak</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-muted">You're on track. Complete today's first session to keep the streak alive.</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
