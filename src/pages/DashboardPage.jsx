import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { getMaterials, getTopicMap, getProgress } from '../api';
import {
  Upload,
  Map,
  HelpCircle,
  Target,
  Calendar,
  BarChart3,
  ArrowRight,
  FileText,
  BookOpen,
  CheckCircle2,
  Sparkles,
  Cpu,
} from 'lucide-react';

export default function DashboardPage() {
  const { user } = useAuth();
  const [stats, setStats] = useState({
    materials: 0,
    topics: 0,
    attempts: 0,
    weak: 0,
    medium: 0,
    strong: 0,
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      getMaterials().catch(() => ({ data: { materials: [] } })),
      getTopicMap().catch(() => ({ data: { topics: [] } })),
      getProgress().catch(() => ({ data: { progress: { overall: {}, attempts: [] } } })),
    ]).then(([matRes, topRes, progRes]) => {
      const prog = progRes.data.progress;
      setStats({
        materials: matRes.data.materials.length,
        topics: topRes.data.topics.filter((t) => !t.parent_topic).length,
        attempts: prog.attempts?.length || 0,
        weak: prog.overall?.current_weak || 0,
        medium: prog.overall?.current_medium || 0,
        strong: prog.overall?.current_strong || 0,
      });
      setLoading(false);
    });
  }, []);

  const steps = [
    { num: 1, title: 'Upload Materials', desc: 'Upload your syllabus, notes, and past papers.', icon: Upload, to: '/upload', done: stats.materials > 0 },
    { num: 2, title: 'View Topic Map', desc: 'See your syllabus broken into topics.', icon: Map, to: '/topic-map', done: stats.topics > 0 },
    { num: 3, title: 'Take Diagnostic Quiz', desc: 'Test yourself on your material.', icon: HelpCircle, to: '/quiz', done: stats.attempts > 0 },
    { num: 4, title: 'View Gap Report', desc: 'See your weak, medium, and strong topics.', icon: Target, to: '/gap-report', done: stats.weak + stats.medium + stats.strong > 0 },
    { num: 5, title: 'Get Revision Plan', desc: 'Get a personalized study plan.', icon: Calendar, to: '/revision-plan', done: false },
  ];

  const statCards = [
    { label: 'Materials', value: stats.materials, icon: FileText, tint: 'bg-blue-50 text-blue-600 ring-blue-100' },
    { label: 'Topics', value: stats.topics, icon: BookOpen, tint: 'bg-violet-50 text-violet-600 ring-violet-100' },
    { label: 'Quizzes Taken', value: stats.attempts, icon: HelpCircle, tint: 'bg-orange-50 text-orange-600 ring-orange-100' },
  ];

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-indigo-600"></div>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-8 animate-slide-up">
        <h1 className="page-title">Welcome back, {user?.username}!</h1>
        <p className="page-subtitle">
          Here's your learning dashboard. Follow the steps below to find your knowledge gaps.
        </p>
      </div>

      {/* Stats Row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
        {statCards.map((s) => (
          <div key={s.label} className="card flex items-center gap-3">
            <div className={`w-11 h-11 rounded-xl flex items-center justify-center ring-1 ${s.tint}`}>
              <s.icon className="w-5 h-5" />
            </div>
            <div>
              <p className="text-2xl font-bold leading-none">{s.value}</p>
              <p className="text-xs text-slate-500 mt-1">{s.label}</p>
            </div>
          </div>
        ))}
        <div className="card flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl flex items-center justify-center ring-1 bg-emerald-50 text-emerald-600 ring-emerald-100">
            <BarChart3 className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 text-xs font-medium">
              <span className="text-rose-600">🔴 {stats.weak}</span>
              <span className="text-amber-600">🟡 {stats.medium}</span>
              <span className="text-emerald-600">🟢 {stats.strong}</span>
            </div>
            <p className="text-xs text-slate-500 mt-1">Topic Status</p>
          </div>
        </div>
      </div>

      {/* Journey Steps */}
      <h2 className="section-title mb-4">Your Learning Journey</h2>
      <div className="space-y-3">
        {steps.map((step, i) => (
          <Link
            key={step.num}
            to={step.to}
            className="card card-hover flex items-center gap-4 group animate-slide-up"
            style={{ animationDelay: `${i * 40}ms` }}
          >
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ring-1 ${
                step.done
                  ? 'bg-emerald-50 text-emerald-600 ring-emerald-100'
                  : 'bg-slate-50 text-slate-400 ring-slate-100'
              }`}
            >
              {step.done ? <CheckCircle2 className="w-5 h-5" /> : <step.icon className="w-5 h-5" />}
            </div>
            <div className="flex-1">
              <h3 className="font-semibold text-slate-900">{step.title}</h3>
              <p className="text-sm text-slate-500">{step.desc}</p>
            </div>
            {step.done ? (
              <span className="text-xs font-semibold text-emerald-600 bg-emerald-50 px-2.5 py-1 rounded-full">
                Done
              </span>
            ) : (
              <span className="text-xs font-semibold text-slate-400 bg-slate-100 px-2.5 py-1 rounded-full">
                Step {step.num}
              </span>
            )}
            <ArrowRight className="w-5 h-5 text-slate-300 group-hover:text-indigo-500 transition-colors" />
          </Link>
        ))}
      </div>

      {/* RAG Info */}
      <div className="mt-8 card bg-gradient-to-br from-indigo-50 to-violet-50 ring-indigo-100">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-white/70 ring-1 ring-indigo-100 flex items-center justify-center shrink-0">
            <Cpu className="w-5 h-5 text-indigo-600" />
          </div>
          <div>
            <h3 className="font-semibold text-indigo-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4" /> How RAG Works Here
            </h3>
            <div className="mt-2 space-y-2 text-sm text-indigo-800/90">
              <p>
                <strong>Retrieval:</strong> Your uploaded PDFs are chunked and embedded into a vector
                database (ChromaDB). When generating quiz questions or explanations, the system first{' '}
                <em>retrieves</em> the most relevant chunks from your material.
              </p>
              <p>
                <strong>Generation:</strong> The AI (Gemini) receives <em>only</em> the retrieved chunks
                as context and is strictly prompted to use <em>only</em> that content. Every answer
                includes a citation back to your source material.
              </p>
              <p>
                <strong>Separation:</strong> The LLM never accesses the vector store directly. Retrieved
                text is passed as context in the prompt — so the AI doesn't hallucinate from its training
                data.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}