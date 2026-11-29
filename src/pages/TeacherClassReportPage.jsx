import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, BarChart3, BookOpenCheck, Target, TrendingDown, Users } from 'lucide-react';
import { getClassReport } from '../api';
import {
  Card,
  EmptyState,
  LoadingBlock,
  PageHeader,
  PriorityBadge,
  ProgressBar,
  SectionHeader,
  StatCard,
  StatusBadge,
} from '../components/ui';

const priorityFor = (score) => (score >= 50 ? 'High' : score >= 25 ? 'Medium' : 'Low');

export default function TeacherClassReportPage() {
  const { classId } = useParams();
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    getClassReport(classId)
      .then((res) => { if (active) setReport(res.data); })
      .catch((err) => {
        if (active) setError(err.response?.data?.error || err.message || 'Could not load the class report.');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [classId]);

  if (loading) {
    return (
      <div>
        <PageHeader title="Class gap report" subtitle="Loading your class analysis…" />
        <LoadingBlock rows={4} />
      </div>
    );
  }

  if (error || !report) {
    return (
      <div>
        <PageHeader title="Class gap report" subtitle="Aggregate weak spots for your class." />
        <EmptyState
          icon={BarChart3}
          title="Report unavailable"
          description={error || 'This class has no report yet.'}
          action={<Link to="/teacher/classes" className="gf-btn-indigo">Back to classes</Link>}
        />
      </div>
    );
  }

  const summary = report.summary || {};
  const gaps = report.gap_report || [];

  return (
    <div>
      <PageHeader
        kicker="Teacher workspace"
        title={report.classroom?.name || 'Class gap report'}
        subtitle="Topics are ranked by class-wide weakness and exam frequency. Only aggregate results are shown — never individual student answers."
        actions={
          <Link to="/teacher/classes" className="gf-btn-secondary !py-2 text-xs">
            <ArrowLeft className="h-3.5 w-3.5" /> All classes
          </Link>
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatCard label="Students assessed" value={summary.studentsAssessed ?? 0} suffix={`of ${summary.students ?? 0}`} icon={Users} tone="indigo" hint="Members with a completed diagnostic" />
        <StatCard label="Average mastery" value={summary.averageMastery ?? 0} suffix="%" icon={Target} tone="emerald" hint="Mean topic score across the class" />
        <StatCard label="Topics analysed" value={summary.topics ?? 0} icon={BookOpenCheck} tone="navy" hint="From class diagnostic results" />
        <StatCard label="Weak topics" value={summary.weakTopics ?? 0} icon={TrendingDown} tone="red" hint="Below 40% class average" />
      </div>

      <Card className="p-5 sm:p-6">
        <SectionHeader
          title="Class revision priorities"
          description="Start group revision at the top of the list."
          action={<span className="gf-badge-neutral">Class code {report.classroom?.code}</span>}
        />
        {gaps.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              icon={BarChart3}
              title="No diagnostics yet"
              description="Once students in this class complete a diagnostic, their aggregated weak topics will appear here."
            />
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <th className="pb-3 pr-4">Priority topic</th>
                  <th className="pb-3 pr-4">Status</th>
                  <th className="pb-3 pr-4">Class score</th>
                  <th className="pb-3 pr-4">Weak / Medium / Strong</th>
                  <th className="pb-3 pr-4">Exam frequency</th>
                  <th className="pb-3">Priority</th>
                </tr>
              </thead>
              <tbody>
                {gaps.map((item) => {
                  const score = item.scorePercent ?? item.score_percent ?? 0;
                  return (
                    <tr key={item.topic} className="border-b border-slate-100 last:border-0">
                      <td className="py-3.5 pr-4">
                        <p className="font-bold text-ink">{item.topic}</p>
                        <p className="mt-0.5 max-w-md leading-relaxed text-muted">{item.reason}</p>
                      </td>
                      <td className="py-3.5 pr-4"><StatusBadge status={item.status} /></td>
                      <td className="py-3.5 pr-4">
                        <div className="flex items-center gap-2">
                          <div className="w-24"><ProgressBar value={score} color={item.status} /></div>
                          <span className="gf-mono font-bold text-ink">{score}%</span>
                        </div>
                      </td>
                      <td className="py-3.5 pr-4 text-muted">
                        <span className="font-bold text-red-600">{item.weakCount ?? 0}</span>
                        {' / '}
                        <span className="font-bold text-amber-600">{item.mediumCount ?? 0}</span>
                        {' / '}
                        <span className="font-bold text-emerald-600">{item.strongCount ?? 0}</span>
                        <span className="ml-1 text-slate-400">of {item.students ?? 0}</span>
                      </td>
                      <td className="py-3.5 pr-4 text-muted">{item.examFrequency ?? item.exam_frequency ?? 0}</td>
                      <td className="py-3.5">
                        <PriorityBadge priority={priorityFor(item.priorityScore ?? item.priority_score ?? 0)} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
