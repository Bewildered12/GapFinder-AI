import { useState, useEffect } from 'react';
import { getGapReport } from '../api';
import { Loader2, AlertTriangle, TrendingDown, TrendingUp, Minus } from 'lucide-react';

export default function GapReportPage() {
  const [report, setReport] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    getGapReport()
      .then((res) => setReport(res.data.gap_report))
      .catch((err) => setError(err.response?.data?.error || 'Failed to load gap report'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-slate-400" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="card text-center py-16">
        <AlertTriangle className="w-12 h-12 text-amber-500 mx-auto mb-4" />
        <h2 className="text-lg font-semibold mb-2 text-slate-800">No Gap Report Yet</h2>
        <p className="text-slate-500">{error}</p>
      </div>
    );
  }

  const weak = report.filter((r) => r.status === 'weak');
  const medium = report.filter((r) => r.status === 'medium');
  const strong = report.filter((r) => r.status === 'strong');

  const summary = [
    { title: 'Weak', count: weak.length, sub: 'Need serious work', icon: TrendingDown, tint: 'bg-rose-50 ring-rose-100', iconTint: 'text-rose-600', numTint: 'text-rose-600', subTint: 'text-rose-500' },
    { title: 'Medium', count: medium.length, sub: 'Partly understood', icon: Minus, tint: 'bg-amber-50 ring-amber-100', iconTint: 'text-amber-600', numTint: 'text-amber-600', subTint: 'text-amber-600' },
    { title: 'Strong', count: strong.length, sub: 'Already good', icon: TrendingUp, tint: 'bg-emerald-50 ring-emerald-100', iconTint: 'text-emerald-600', numTint: 'text-emerald-600', subTint: 'text-emerald-600' },
  ];

  return (
    <div>
      <div className="mb-6 animate-slide-up">
        <h1 className="page-title">Gap Report</h1>
        <p className="page-subtitle">
          Your knowledge gaps identified from quiz performance, sorted by priority.
        </p>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
        {summary.map((s) => (
          <div key={s.title} className={`card ring-1 ${s.tint}`}>
            <div className="flex items-center gap-2 mb-2">
              <s.icon className={`w-5 h-5 ${s.iconTint}`} />
              <h3 className={`font-semibold ${s.numTint}`}>{s.title}</h3>
            </div>
            <p className={`text-3xl font-bold ${s.numTint}`}>{s.count}</p>
            <p className={`text-xs mt-1 ${s.subTint}`}>{s.sub}</p>
          </div>
        ))}
      </div>

      {/* Detailed Report */}
      <div className="space-y-3">
        {report.map((item, i) => {
          const accent =
            item.status === 'strong'
              ? 'border-l-emerald-400'
              : item.status === 'medium'
              ? 'border-l-amber-400'
              : 'border-l-rose-400';
          const bar =
            item.status === 'strong'
              ? 'bg-emerald-500'
              : item.status === 'medium'
              ? 'bg-amber-500'
              : 'bg-rose-500';
          return (
            <div
              key={i}
              className={`card border-l-4 ${accent} animate-slide-up`}
              style={{ animationDelay: `${i * 40}ms` }}
            >
              <div className="flex items-start gap-4">
                <div className="text-2xl shrink-0">{item.emoji}</div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <h3 className="font-semibold text-lg text-slate-900">{item.topic}</h3>
                    <span className={`badge-${item.status}`}>
                      {item.status.charAt(0).toUpperCase() + item.status.slice(1)}
                    </span>
                  </div>

                  <p className="text-sm text-slate-600 mb-3">{item.reason}</p>

                  {/* Stats */}
                  <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm">
                    <div>
                      <span className="text-slate-500">Score: </span>
                      <span className="font-semibold text-slate-800">{item.score_percent}%</span>
                    </div>
                    <div>
                      <span className="text-slate-500">Correct: </span>
                      <span className="font-semibold text-emerald-600">{item.correct}</span>
                      <span className="text-slate-400"> / {item.total_questions}</span>
                    </div>
                    {item.exam_frequency > 0 && (
                      <div>
                        <span className="text-slate-500">Exam frequency: </span>
                        <span className="font-semibold text-orange-600">{item.exam_frequency}×</span>
                      </div>
                    )}
                    <div>
                      <span className="text-slate-500">Priority: </span>
                      <span className="font-semibold text-indigo-600">{item.priority_score}</span>
                    </div>
                  </div>

                  {/* Score Bar */}
                  <div className="mt-3 w-full bg-slate-200 rounded-full h-2.5 overflow-hidden">
                    <div
                      className={`h-2.5 rounded-full ${bar}`}
                      style={{ width: `${item.score_percent}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}