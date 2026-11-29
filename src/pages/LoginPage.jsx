import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { Target, BookOpen, Brain, ChartNoAxesCombined, Sparkles } from 'lucide-react';

const FEATURES = [
  {
    icon: BookOpen,
    title: 'Upload Your Materials',
    desc: 'Syllabus, notes, and past papers — the AI reads them all.',
  },
  {
    icon: Brain,
    title: 'AI Diagnosis',
    desc: 'Diagnostic quiz finds your weak spots with cited explanations.',
  },
  {
    icon: ChartNoAxesCombined,
    title: 'Personalized Plan',
    desc: 'A revision plan that adapts as you improve.',
  },
];

export default function LoginPage() {
  const [isRegister, setIsRegister] = useState(false);
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login, register } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (isRegister) {
        await register(username, email, password);
      } else {
        await login(username, password);
      }
      navigate('/');
    } catch (err) {
      setError(err.response?.data?.error || 'Something went wrong');
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = () => {
    setUsername('demo');
    setPassword('demo123');
    setIsRegister(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Left Panel — Branding */}
      <div className="hidden lg:flex lg:w-1/2 relative overflow-hidden bg-gradient-to-br from-indigo-600 via-indigo-600 to-violet-700 text-white p-12 flex-col justify-between">
        {/* decorative blobs */}
        <div className="absolute -top-24 -right-24 w-96 h-96 bg-violet-500/30 rounded-full blur-3xl" />
        <div className="absolute -bottom-32 -left-16 w-96 h-96 bg-indigo-400/30 rounded-full blur-3xl" />

        <div className="relative">
          <div className="flex items-center gap-3 mb-10">
            <div className="w-12 h-12 bg-white/15 backdrop-blur rounded-xl flex items-center justify-center ring-1 ring-white/20">
              <Target className="w-7 h-7" />
            </div>
            <h1 className="text-3xl font-bold tracking-tight">GapFinder AI</h1>
          </div>
          <p className="text-xl text-indigo-100 leading-relaxed max-w-md">
            Stop studying everything equally. Find what you don't know, and fix it.
          </p>
        </div>

        <div className="relative space-y-5">
          {FEATURES.map((f) => (
            <div
              key={f.title}
              className="flex items-start gap-4 p-4 rounded-xl bg-white/5 backdrop-blur ring-1 ring-white/10"
            >
              <div className="w-10 h-10 bg-white/10 rounded-lg flex items-center justify-center shrink-0">
                <f.icon className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-semibold">{f.title}</h3>
                <p className="text-indigo-200 text-sm mt-0.5">{f.desc}</p>
              </div>
            </div>
          ))}
        </div>

        <p className="relative text-indigo-300 text-sm">Built with RAG · Gemini · ChromaDB</p>
      </div>

      {/* Right Panel — Form */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-8">
        <div className="w-full max-w-md animate-slide-up">
          <div className="lg:hidden flex items-center gap-3 mb-8">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 flex items-center justify-center shadow-sm">
              <Target className="w-5 h-5 text-white" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">GapFinder AI</h1>
          </div>

          <div className="bg-white rounded-2xl shadow-sm ring-1 ring-slate-900/5 p-7 sm:p-8">
            <div className="flex items-center gap-2 mb-1">
              <Sparkles className="w-5 h-5 text-indigo-500" />
              <h2 className="text-2xl font-bold tracking-tight text-slate-900">
                {isRegister ? 'Create an account' : 'Welcome back'}
              </h2>
            </div>
            <p className="text-slate-500 mb-6">
              {isRegister
                ? 'Sign up to start finding your knowledge gaps.'
                : 'Log in to continue your learning journey.'}
            </p>

            {error && (
              <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 text-sm animate-fade-in">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Username</label>
                <input
                  type="text"
                  className="input-field"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  placeholder="e.g., demo"
                />
              </div>

              {isRegister && (
                <div className="animate-fade-in">
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">Email</label>
                  <input
                    type="email"
                    className="input-field"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    placeholder="you@example.com"
                  />
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Password</label>
                <input
                  type="password"
                  className="input-field"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  placeholder="••••••••"
                />
              </div>

              <button type="submit" className="btn-primary w-full" disabled={loading}>
                {loading ? 'Please wait...' : isRegister ? 'Create Account' : 'Log In'}
              </button>
            </form>

            <div className="mt-6 text-center space-y-3">
              <button
                onClick={() => {
                  setIsRegister(!isRegister);
                  setError('');
                }}
                className="text-sm text-indigo-600 hover:text-indigo-800 font-medium"
              >
                {isRegister ? 'Already have an account? Log in' : "Don't have an account? Sign up"}
              </button>

              {!isRegister && (
                <div>
                  <button
                    onClick={fillDemo}
                    className="text-xs text-slate-500 hover:text-indigo-700 bg-slate-100 hover:bg-indigo-50 px-3.5 py-1.5 rounded-full transition-colors"
                  >
                    Use demo credentials (demo / demo123)
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}