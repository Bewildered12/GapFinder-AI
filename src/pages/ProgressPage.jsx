import { useState, useEffect } from 'react';
import { getProgress } from '../api';
import { Loader2, AlertTriangle } from 'lucide-react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
} from 'recharts';

const STATUS_COLORS = { weak: '#f43f5e', medium: '#f59e0b', strong: '#10b981' };

export default function ProgressPage() {
  const [progress, setProgress] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    getProgress()
      .then((res) => setProgress(res.data.progress))
      .catch((err) => setError(err.response?.data?.error || 'Failed to load progress'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-slate-400" />
      </div>
    );
  }

  if (error || !progress) {
    return (
      <div className="card text-center py-16">
        <AlertTriangle className="w-12 h-12 text-amber-500 mx-auto mb-4" />
        <h2 className="text-lg font-semibold mb-2 text-slate-800">No Progress Data</h2>
        <p className="text-slate-500">{error || 'Take some quizzes to see your progress.'}</p>
      </div>
    );
  }

  const { overall, topic_progress, attempts } = progress;

  const attemptChartData = (attempts || []).map((a, i) => ({
    name: `Quiz ${i + 1}`,
    score: a.score_percent,
  }));

  const topicBarData = Object.entries(topic_progress || {}).map(([topic, scores]) => {
    const latest = scores[scores.length - 1];
    return {
      topic: topic.length > 20 ? topic.substring(0, 18) + '...' : topic,
      fullTopic: topic,
      score: latest?.score_percent || 0,
      status: latest?.status || 'weak',
    };
  });

  const topicLineData = {};
  Object.entries(topic_progress || {}).forEach(([topic, scores]) => {
    scores.forEach((s, i) => {
      if (!topicLineData[i]) topicLineData[i] = { attempt: `Attempt ${i + 1}` };
      topicLineData[i][topic] = s.score_percent;
    });
  });
  const topicLineArray = Object.values(topicLineData);
  const topicNames = Object.keys(topic_progress || {});
  const lineColors = ['#6366f1', '#8b5cf6', '#14b8a6', '#f97316', '#ec4899', '#06b6d4'];

  const stats = [
    { label: 'Topics', value: overall?.total_topics || 0, tint: 'text-slate-900' },
    { label: '🔴 Weak', value: overall?.current_weak || 0, tint: 'text-rose-600' },
    { label: '🟡 Medium', value: overall?.current_medium || 0, tint: 'text-amber-600' },
    { label: '🟢 Strong', value: overall?.current_strong || 0, tint: 'text-emerald-600' },
  ];

  const axisStyle = { fontSize: 12, fill: '#94a3b8' };

  return (
    <div>
      <div className="mb-6 animate-slide-up">
        <h1 className="page-title">Progress Dashboard</h1>
        <p className="page-subtitle">Track your improvement across quizzes and topics.</p>
      </div>

      {/* Overview Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
        {stats.map((s) => (
          <div key={s.label} className="card text-center">
            <p className={`text-3xl font-bold ${s.tint}`}>{s.value}</p>
            <p className="text-sm text-slate-500 mt-1">{s.label}</p>
          </div>
        ))}
      </div>

      {/* Overall Score Trend */}
      {attemptChartData.length > 0 && (
        <div className="card mb-6">
          <h3 className="section-title mb-4">Overall Quiz Scores</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={attemptChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="name" tick={axisStyle} />
                <YAxis domain={[0, 100]} tick={axisStyle} />
                <Tooltip
                  contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0', fontSize: 13 }}
                />
                <Line
                  type="monotone"
                  dataKey="score"
                  stroke="#6366f1"
                  strokeWidth={3}
                  dot={{ r: 5, fill: '#6366f1' }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Topic Score Bars */}
      {topicBarData.length > 0 && (
        <div className="card mb-6">
          <h3 className="section-title mb-4">Current Topic Scores</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={topicBarData} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis type="number" domain={[0, 100]} tick={axisStyle} />
                <YAxis dataKey="topic" type="category" width={140} tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip
                  formatter={(value, name, props) => [`${value}%`, props.payload.fullTopic]}
                  contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0', fontSize: 13 }}
                />
                <Bar dataKey="score" radius={[0, 6, 6, 0]}>
                  {topicBarData.map((entry, index) => (
                    <Cell key={index} fill={STATUS_COLORS[entry.status] || '#6366f1'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Topic Progress Over Time */}
      {topicLineArray.length > 1 && (
        <div className="card mb-6">
          <h3 className="section-title mb-4">Topic Improvement Over Time</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={topicLineArray}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="attempt" tick={axisStyle} />
                <YAxis domain={[0, 100]} tick={axisStyle} />
                <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0', fontSize: 13 }} />
                {topicNames.map((topic, i) => (
                  <Line
                    key={topic}
                    type="monotone"
                    dataKey={topic}
                    stroke={lineColors[i % lineColors.length]}
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 flex flex-wrap gap-3">
            {topicNames.map((topic, i) => (
              <div key={topic} className="flex items-center gap-1.5 text-xs text-slate-600">
                <div
                  className="w-3 h-3 rounded-full"
                  style={{ backgroundColor: lineColors[i % lineColors.length] }}
                />
                {topic}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Attempt History Table */}
      {attempts && attempts.length > 0 && (
        <div className="card">
          <h3 className="section-title mb-3">Quiz History</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className="text-left py-2.5 px-3 font-semibold text-slate-500">Quiz</th>
                  <th className="text-left py-2.5 px-3 font-semibold text-slate-500">Date</th>
                  <th className="text-left py-2.5 px-3 font-semibold text-slate-500">Score</th>
                  <th className="text-left py-2.5 px-3 font-semibold text-slate-500">Correct</th>
                </tr>
              </thead>
              <tbody>
                {attempts.map((a, i) => (
                  <tr key={a.id} className="border-b border-slate-100 hover:bg-slate-50 transition-colors">
                    <td className="py-2.5 px-3 font-medium text-slate-800">Quiz {i + 1}</td>
                    <td className="py-2.5 px-3 text-slate-500">
                      {a.date ? new Date(a.date).toLocaleDateString() : '—'}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="font-semibold text-slate-900">
                        {a.score_percent?.toFixed(0)}%
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-500">
                      {a.correct_answers} / {a.total_questions}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}