import { useState, useEffect } from 'react';
import { createRevisionPlan, getRevisionPlan } from '../api';
import { Calendar, Loader2, Clock, AlertTriangle, Lightbulb, RefreshCw, CalendarDays } from 'lucide-react';

export default function RevisionPlanPage() {
  const [plan, setPlan] = useState(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [days, setDays] = useState(7);
  const [hours, setHours] = useState(2);
  const [error, setError] = useState(null);

  useEffect(() => {
    getRevisionPlan()
      .then((res) => setPlan(res.data.plan))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const handleGenerate = async () => {
    setGenerating(true);
    setError(null);
    try {
      const res = await createRevisionPlan(days, hours);
      setPlan(res.data.plan);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to generate plan');
    } finally {
      setGenerating(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-slate-400" />
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6 animate-slide-up">
        <h1 className="page-title">Revision Plan</h1>
        <p className="page-subtitle">
          A personalized study plan based on your gap analysis. Weak, high-exam-frequency topics come
          first.
        </p>
      </div>

      {/* Generator */}
      <div className="card mb-6">
        <h3 className="section-title mb-3">Generate / Update Plan</h3>
        <div className="flex flex-col sm:flex-row sm:items-end gap-4 flex-wrap">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Days Available</label>
            <input
              type="number"
              min="1"
              max="30"
              value={days}
              onChange={(e) => setDays(parseInt(e.target.value) || 1)}
              className="input-field w-full sm:w-24"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Hours per Day</label>
            <input
              type="number"
              min="0.5"
              max="12"
              step="0.5"
              value={hours}
              onChange={(e) => setHours(parseFloat(e.target.value) || 1)}
              className="input-field w-full sm:w-24"
            />
          </div>
          <button onClick={handleGenerate} className="btn-primary" disabled={generating}>
            {generating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Generating...
              </>
            ) : (
              <>
                <RefreshCw className="w-4 h-4" />
                {plan ? 'Regenerate Plan' : 'Generate Plan'}
              </>
            )}
          </button>
        </div>
        {error && (
          <div className="mt-3 p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 text-sm flex items-center gap-2">
            <AlertTriangle className="w-4 h-4" />
            {error}
          </div>
        )}
      </div>

      {/* Plan Display */}
      {plan && (
        <>
          {/* Summary */}
          {plan.summary && (
            <div className="card mb-6 bg-gradient-to-br from-indigo-50 to-violet-50 ring-indigo-100">
              <p className="text-indigo-900">{plan.summary}</p>
              <div className="flex flex-wrap items-center gap-4 mt-3 text-sm text-indigo-700">
                <span className="flex items-center gap-1.5">
                  <CalendarDays className="w-4 h-4" /> {plan.available_days} days
                </span>
                <span className="flex items-center gap-1.5">
                  <Clock className="w-4 h-4" /> {plan.hours_per_day}h/day
                </span>
                <span className="flex items-center gap-1.5">
                  <Calendar className="w-4 h-4" /> {plan.total_hours}h total
                </span>
              </div>
            </div>
          )}

          {/* Gap Report Summary */}
          {plan.gap_report && (
            <div className="mb-6">
              <h3 className="section-title mb-3">Topics by Priority</h3>
              <div className="flex flex-wrap gap-2">
                {plan.gap_report.map((item, i) => (
                  <span key={i} className={`badge-${item.status} text-sm py-1 px-3`}>
                    {item.emoji} {item.topic} ({item.score_percent}%)
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Daily Plan */}
          {plan.daily_plan && (
            <div className="space-y-4 mb-8">
              <h3 className="section-title">Day-by-Day Schedule</h3>
              {plan.daily_plan.map((day, i) => (
                <div key={i} className="card animate-slide-up" style={{ animationDelay: `${i * 40}ms` }}>
                  <div className="flex items-center gap-2 mb-3">
                    <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100 flex items-center justify-center">
                      <Calendar className="w-4 h-4" />
                    </div>
                    <h4 className="font-semibold text-lg text-slate-900">{day.date_label}</h4>
                  </div>
                  <div className="space-y-2">
                    {day.sessions?.map((sess, j) => (
                      <div
                        key={j}
                        className={`flex items-center gap-3 p-3 rounded-lg ring-1 ${
                          sess.priority === 'high'
                            ? 'bg-rose-50 ring-rose-100'
                            : sess.priority === 'medium'
                            ? 'bg-amber-50 ring-amber-100'
                            : 'bg-emerald-50 ring-emerald-100'
                        }`}
                      >
                        <Clock className="w-4 h-4 text-slate-500 shrink-0" />
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-sm text-slate-800">{sess.topic}</p>
                          <p className="text-xs text-slate-600">{sess.activity}</p>
                        </div>
                        <span className="text-sm font-medium text-slate-600 shrink-0">
                          {sess.duration_minutes} min
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Tips */}
          {plan.tips && plan.tips.length > 0 && (
            <div className="card bg-amber-50 ring-amber-100">
              <div className="flex items-center gap-2 mb-3">
                <Lightbulb className="w-5 h-5 text-amber-600" />
                <h3 className="font-semibold text-amber-900">Study Tips</h3>
              </div>
              <ul className="space-y-2">
                {plan.tips.map((tip, i) => (
                  <li key={i} className="text-sm text-amber-800 flex items-start gap-2">
                    <span className="mt-0.5">💡</span>
                    {tip}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      {!plan && !generating && (
        <div className="card text-center py-16 text-slate-400">
          <Calendar className="w-14 h-14 mx-auto mb-4 text-slate-300" />
          <p className="text-lg font-semibold text-slate-600">No revision plan yet</p>
          <p className="text-sm mt-1">Take a quiz first, then generate your personalized plan.</p>
        </div>
      )}
    </div>
  );
}