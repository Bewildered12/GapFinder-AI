import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  AtSign,
  BrainCircuit,
  BookOpen,
  Check,
  Eye,
  EyeOff,
  FileText,
  GraduationCap,
  LockKeyhole,
  Mail,
  Phone,
  ScanSearch,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
  UserRound,
  Users,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { Logo } from '../components/ui';

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;

function GoogleIcon({ className = '' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.9h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.4Z" />
      <path fill="#34A853" d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.7-5.6-4H3.1v2.6A10 10 0 0 0 12 22Z" />
      <path fill="#FBBC05" d="M6.4 14.1a6 6 0 0 1 0-3.8V7.7H3.1a10 10 0 0 0 0 9l3.3-2.6Z" />
      <path fill="#EA4335" d="M12 6c1.5 0 2.8.5 3.8 1.5l2.8-2.8A10 10 0 0 0 3.1 7.7l3.3 2.6C7.2 7.7 9.4 6 12 6Z" />
    </svg>
  );
}

function loadGoogleScript() {
  if (typeof window === 'undefined') return Promise.reject(new Error('Window unavailable'));
  if (window.google?.accounts?.id) return Promise.resolve();

  const existing = document.getElementById('google-identity-script');
  if (existing) {
    return new Promise((resolve, reject) => {
      if (window.google?.accounts?.id) {
        resolve();
        return;
      }
      existing.addEventListener('load', resolve, { once: true });
      existing.addEventListener('error', () => reject(new Error('Google script failed')), { once: true });
    });
  }

  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.id = 'google-identity-script';
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = resolve;
    script.onerror = () => reject(new Error('Google script failed'));
    document.head.appendChild(script);
  });
}

function GoogleAuthButton({ onCredential, onFallback, disabled }) {
  const containerRef = useRef(null);
  const [rendered, setRendered] = useState(false);

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID || !containerRef.current) return undefined;
    let cancelled = false;

    loadGoogleScript()
      .then(() => {
        if (cancelled || !window.google?.accounts?.id || !containerRef.current) return;
        window.google.accounts.id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          callback: (response) => {
            if (response?.credential) onCredential(response.credential);
          },
          auto_select: false,
          cancel_on_tap_outside: true,
        });
        window.google.accounts.id.renderButton(containerRef.current, {
          theme: 'outline',
          size: 'large',
          width: 360,
          text: 'signin_with',
          shape: 'pill',
          logo_alignment: 'left',
        });
        setRendered(true);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [onCredential]);

  return (
    <div className="w-full">
      {GOOGLE_CLIENT_ID && (
        <div ref={containerRef} className={rendered ? 'flex w-full justify-center' : 'hidden'} />
      )}
      {(!GOOGLE_CLIENT_ID || !rendered) && (
        <button
          type="button"
          onClick={onFallback}
          disabled={disabled}
          className="gf-btn-secondary w-full !py-2.5 disabled:opacity-60"
        >
          <GoogleIcon className="h-4 w-4" /> Continue with Google
        </button>
      )}
    </div>
  );
}

function KnowledgeIllustration() {
  return (
    <div className="relative mx-auto h-[340px] w-full max-w-[440px]">
      <div className="absolute inset-0 rounded-[40px] bg-gradient-to-br from-indigo-400/20 to-violet-300/10 blur-2xl" />
      <div className="absolute left-1/2 top-1/2 h-[280px] w-[280px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/15" />
      <div className="absolute left-1/2 top-1/2 h-[210px] w-[210px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/10" />
      <div className="absolute left-1/2 top-1/2 h-[140px] w-[140px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/10" />
      <div className="animate-orbit absolute left-1/2 top-1/2 h-[280px] w-[280px] -translate-x-1/2 -translate-y-1/2">
        <span className="absolute left-1/2 top-0 h-2.5 w-2.5 -translate-x-1/2 rounded-full bg-emerald-300 shadow-[0_0_16px_4px_rgba(110,231,183,0.5)]" />
        <span className="absolute bottom-4 right-8 h-2 w-2 rounded-full bg-amber-300 shadow-[0_0_14px_3px_rgba(252,211,77,0.5)]" />
      </div>

      <div className="absolute left-1/2 top-1/2 grid h-24 w-24 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-3xl border border-white/30 bg-white/15 shadow-2xl backdrop-blur-xl">
        <div className="grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-indigo-400 to-violet-500 shadow-lg">
          <BrainCircuit className="h-7 w-7 text-white" />
        </div>
      </div>

      <div className="absolute left-2 top-14 flex items-center gap-2.5 rounded-2xl border border-white/20 bg-white/10 px-3.5 py-2.5 backdrop-blur-xl animate-fade-up">
        <div className="grid h-8 w-8 place-items-center rounded-lg bg-red-400/25 text-red-200"><ScanSearch className="h-4 w-4" /></div>
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-indigo-200">Gap detected</p>
          <p className="text-sm font-bold text-white">KVL · 35%</p>
        </div>
      </div>

      <div className="absolute right-0 top-1/3 flex items-center gap-2.5 rounded-2xl border border-white/20 bg-white/10 px-3.5 py-2.5 backdrop-blur-xl animate-fade-up" style={{ animationDelay: '120ms' }}>
        <div className="grid h-8 w-8 place-items-center rounded-lg bg-emerald-400/25 text-emerald-200"><Check className="h-4 w-4" /></div>
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-indigo-200">Mastered</p>
          <p className="text-sm font-bold text-white">Op-Amps · 82%</p>
        </div>
      </div>

      <div className="absolute bottom-12 left-1/2 flex -translate-x-1/2 items-center gap-2.5 rounded-2xl border border-white/20 bg-white/10 px-3.5 py-2.5 backdrop-blur-xl animate-fade-up" style={{ animationDelay: '240ms' }}>
        <div className="grid h-8 w-8 place-items-center rounded-lg bg-indigo-400/30 text-indigo-100"><TrendingUp className="h-4 w-4" /></div>
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-indigo-200">Knowledge score</p>
          <p className="text-sm font-bold text-white">42% → 64%</p>
        </div>
      </div>

      <div className="absolute bottom-3 left-6 flex items-center gap-1.5 text-[10px] text-indigo-200/80">
        <FileText className="h-3 w-3" /> Grounded in uploaded material
      </div>
    </div>
  );
}

const EMPTY_DETAILS = {
  name: '',
  username: '',
  phone: '',
  email: '',
  password: '',
  confirmPassword: '',
  role: 'student',
  rollNumber: '',
  teacherIdNumber: '',
  course: '',
  semester: '',
  department: '',
};

export default function LoginPage() {
  const [mode, setMode] = useState('login');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [details, setDetails] = useState(EMPTY_DETAILS);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);

  const { login, register, googleSignIn, enterDemo } = useAuth();
  const navigate = useNavigate();

  const clearMessages = () => {
    setError('');
    setNotice('');
  };

  const switchMode = (next) => {
    setMode(next);
    clearMessages();
  };

  const handleLogin = async (event) => {
    event.preventDefault();
    clearMessages();
    setLoading(true);
    try {
      await login(identifier, password);
      navigate('/');
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to sign in. Check your details or use the demo workspace.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (event) => {
    event.preventDefault();
    clearMessages();

    const idField = details.role === 'teacher' ? 'teacherIdNumber' : 'rollNumber';
    const required = ['name', 'username', 'phone', 'email', 'password', 'confirmPassword', idField];
    if (required.some((key) => !String(details[key] || '').trim())) {
      setError('Please complete every field to create your account.');
      return;
    }
    if (details.password !== details.confirmPassword) {
      setError('Passwords do not match. Re-enter both passwords.');
      return;
    }
    if (details.password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.email.trim())) {
      setError('Enter a valid email address.');
      return;
    }
    if (!/^\+?[\d\s()-]{7,18}$/.test(details.phone.trim())) {
      setError('Enter a valid mobile number, for example +91 98765 43210.');
      return;
    }
    if (!/^[A-Za-z0-9][A-Za-z0-9 /_.-]{1,39}$/.test(details[idField].trim())) {
      setError(details.role === 'teacher'
        ? 'Teacher ID must be 2-40 characters using letters, numbers, spaces, slashes, dots, hyphens, or underscores.'
        : 'Roll number must be 2-40 characters using letters, numbers, spaces, slashes, dots, hyphens, or underscores.');
      return;
    }

    setLoading(true);
    try {
      await register({
        name: details.name.trim(),
        username: details.username.trim(),
        phone: details.phone.trim(),
        email: details.email.trim().toLowerCase(),
        password: details.password,
        confirmPassword: details.confirmPassword,
        role: details.role,
        rollNumber: details.role === 'student' ? details.rollNumber.trim() : '',
        teacherIdNumber: details.role === 'teacher' ? details.teacherIdNumber.trim() : '',
      });
      navigate('/');
    } catch (err) {
      setError(
        err.response?.data?.error
          || err.message
          || 'Could not create your account. Try Google sign-in or the demo workspace.',
      );
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleCredential = useCallback(
    async (idToken) => {
      clearMessages();
      setLoading(true);
      try {
        await googleSignIn(idToken);
        navigate('/');
      } catch (err) {
        setError(err.response?.data?.error || 'Google sign-in failed. Try the demo workspace.');
      } finally {
        setLoading(false);
      }
    },
    [googleSignIn, navigate],
  );

  const handleGoogleFallback = useCallback(async () => {
    clearMessages();
    setNotice('Google OAuth is not configured here. Opening a demo Google profile instead.');
    setLoading(true);
    try {
      await googleSignIn();
      navigate('/');
    } catch (err) {
      setError('Could not open the Google demo profile. Use the demo workspace below.');
    } finally {
      setLoading(false);
    }
  }, [googleSignIn, navigate]);

  const startDemo = async (role = 'password') => {
    setLoading(true);
    clearMessages();
    await enterDemo(role);
    setLoading(false);
    navigate('/');
  };

  const field = (key) => ({
    value: details[key],
    onChange: (event) => setDetails((prev) => ({ ...prev, [key]: event.target.value })),
  });

  return (
    <div className="min-h-screen bg-canvas lg:flex">
      {/* Left: form */}
      <div className="flex min-h-screen flex-1 flex-col px-5 py-6 sm:px-10 lg:px-14 lg:py-10">
        <div className="flex items-center justify-between">
          <Logo />
          <span className="hidden rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-500 sm:block">
            Student workspace
          </span>
        </div>

        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-[460px] animate-fade-up">
            <div className="mb-7">
              <div className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-[11px] font-semibold text-indigo-700">
                <Sparkles className="h-3.5 w-3.5" /> AI diagnostic study companion
              </div>
              <h1 className="text-[32px] font-bold leading-tight tracking-[-0.04em] text-ink sm:text-[38px]">
                {mode === 'login' ? 'Welcome back.' : 'Start finding your gaps.'}
              </h1>
              <p className="mt-2 text-[15px] leading-relaxed text-muted">
                Don't study everything. Study what you're missing.
              </p>
            </div>

            <div className="mb-6 inline-flex rounded-xl bg-slate-100 p-1">
              {[
                { id: 'login', label: 'Sign in' },
                { id: 'register', label: 'Create account' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => switchMode(tab.id)}
                  className={`rounded-lg px-4 py-2 text-[13px] font-semibold transition ${mode === tab.id ? 'bg-white text-ink shadow-sm ring-1 ring-slate-200' : 'text-muted hover:text-ink'}`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {error && (
              <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-[13px] text-red-700 animate-fade-in">
                {error}
              </div>
            )}
            {notice && (
              <div className="mb-4 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-3 text-[13px] text-indigo-700 animate-fade-in">
                {notice}
              </div>
            )}

            {mode === 'login' && (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="gf-label" htmlFor="identifier">Email or username</label>
                  <div className="relative">
                    <Mail className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="identifier"
                      className="gf-input !pl-10"
                      value={identifier}
                      onChange={(event) => setIdentifier(event.target.value)}
                      placeholder="alex.morgan@student.edu"
                      autoComplete="username"
                      required
                    />
                  </div>
                </div>
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label className="gf-label !mb-0" htmlFor="password">Password</label>
                    <button type="button" className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800">Forgot password?</button>
                  </div>
                  <div className="relative">
                    <LockKeyhole className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      className="gf-input !pl-10 !pr-10"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder="Your password"
                      autoComplete="current-password"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((value) => !value)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <button type="submit" className="gf-btn-primary w-full !py-3" disabled={loading}>
                  {loading ? 'Please wait…' : 'Sign in'}
                  {!loading && <ArrowRight className="h-4 w-4" />}
                </button>
              </form>
            )}

            {mode === 'register' && (
              <form onSubmit={handleRegister} className="space-y-4">
                <div>
                  <span className="gf-label">I am a</span>
                  <div className="flex rounded-xl bg-slate-100 p-1">
                    {[
                      { id: 'student', label: 'Student' },
                      { id: 'teacher', label: 'Teacher' },
                    ].map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => setDetails((current) => ({
                          ...current,
                          role: option.id,
                          rollNumber: option.id === 'student' ? current.rollNumber : '',
                          teacherIdNumber: option.id === 'teacher' ? current.teacherIdNumber : '',
                          course: option.id === 'student' ? current.course : '',
                          semester: option.id === 'student' ? current.semester : '',
                          department: option.id === 'teacher' ? current.department : '',
                        }))}
                        className={`flex-1 rounded-lg px-4 py-2 text-xs font-semibold transition ${
                          details.role === option.id
                            ? 'bg-white text-ink shadow-sm ring-1 ring-slate-200'
                            : 'text-muted hover:text-ink'
                        }`}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                  <p className="mt-1.5 text-[10px] leading-relaxed text-slate-400">
                    Teachers create classes and share codes; students join with a code.
                  </p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="gf-label" htmlFor="name">Full name</label>
                    <div className="relative">
                      <UserRound className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input id="name" className="gf-input !pl-10" placeholder="Alex Morgan" autoComplete="name" required {...field('name')} />
                    </div>
                  </div>
                  <div>
                    <label className="gf-label" htmlFor="username">Username</label>
                    <div className="relative">
                      <AtSign className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input id="username" className="gf-input !pl-10" placeholder="alex_morgan" autoComplete="username" required {...field('username')} />
                    </div>
                  </div>
                  <div>
                    <label className="gf-label" htmlFor="phone">Mobile number</label>
                    <div className="relative">
                      <Phone className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input id="phone" className="gf-input !pl-10" placeholder="+91 98765 43210" autoComplete="tel" inputMode="tel" required {...field('phone')} />
                    </div>
                  </div>
                  <div>
                    <label className="gf-label" htmlFor="email">Email address</label>
                    <div className="relative">
                      <Mail className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input id="email" type="email" className="gf-input !pl-10" placeholder="alex.morgan@student.edu" autoComplete="email" required {...field('email')} />
                    </div>
                  </div>
                  <div>
                    <label className="gf-label" htmlFor="id-number">
                      {details.role === 'teacher' ? 'Teacher ID number' : 'Roll number'}
                    </label>
                    <div className="relative">
                      <ShieldCheck className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        id="id-number"
                        className="gf-input !pl-10"
                        placeholder={details.role === 'teacher' ? 'FAC-ECE-014' : 'ECE-2026-042'}
                        autoComplete="off"
                        required
                        {...field(details.role === 'teacher' ? 'teacherIdNumber' : 'rollNumber')}
                      />
                    </div>
                  </div>
                  {details.role === 'student' ? (
                    <>
                      <div>
                        <label className="gf-label" htmlFor="course">Class / Course <span className="font-normal text-slate-400">(optional)</span></label>
                        <div className="relative">
                          <BookOpen className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                          <input id="course" className="gf-input !pl-10" placeholder="B.Tech ECE" autoComplete="organization-title" {...field('course')} />
                        </div>
                      </div>
                      <div className="sm:col-span-2">
                        <label className="gf-label" htmlFor="semester">Semester <span className="font-normal text-slate-400">(optional)</span></label>
                        <div className="relative">
                          <GraduationCap className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                          <input id="semester" className="gf-input !pl-10" placeholder="Semester VI" autoComplete="off" {...field('semester')} />
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="sm:col-span-2">
                      <label className="gf-label" htmlFor="department">Department <span className="font-normal text-slate-400">(optional)</span></label>
                      <div className="relative">
                        <BookOpen className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input id="department" className="gf-input !pl-10" placeholder="Electronics & Communication Engineering" autoComplete="organization-title" {...field('department')} />
                      </div>
                    </div>
                  )}
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="gf-label" htmlFor="new-password">Password</label>
                    <div className="relative">
                      <LockKeyhole className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        id="new-password"
                        type={showPassword ? 'text' : 'password'}
                        className="gf-input !pl-10 !pr-10"
                        placeholder="At least 8 characters"
                        autoComplete="new-password"
                        minLength={8}
                        required
                        {...field('password')}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((value) => !value)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="gf-label" htmlFor="confirm-password">Confirm password</label>
                    <div className="relative">
                      <ShieldCheck className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        id="confirm-password"
                        type={showPassword ? 'text' : 'password'}
                        className="gf-input !pl-10"
                        placeholder="Repeat your password"
                        autoComplete="new-password"
                        minLength={8}
                        required
                        {...field('confirmPassword')}
                      />
                    </div>
                  </div>
                </div>
                <button type="submit" className="gf-btn-primary w-full !py-3" disabled={loading}>
                  {loading ? 'Creating account…' : 'Create account'}
                  {!loading && <ArrowRight className="h-4 w-4" />}
                </button>
                <p className="text-center text-[11px] leading-relaxed text-slate-400">
                  By continuing, you agree to use GapFinder AI only for your own study material.
                </p>
              </form>
            )}

            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-slate-200" />
              <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">or continue with</span>
              <div className="h-px flex-1 bg-slate-200" />
            </div>

            <GoogleAuthButton
              onCredential={handleGoogleCredential}
              onFallback={handleGoogleFallback}
              disabled={loading}
            />

            <button
              type="button"
              onClick={() => startDemo('student')}
              disabled={loading}
              className="group mt-3 flex w-full items-center gap-3 rounded-xl border border-indigo-200 bg-gradient-to-r from-indigo-50 to-white p-3.5 text-left transition hover:border-indigo-300 hover:shadow-md disabled:opacity-60"
            >
              <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-indigo-600 to-violet-500 text-white shadow-sm">
                <Sparkles className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-bold text-ink">Continue as demo student</p>
                <p className="text-[11px] text-muted">Full ECE dataset · no setup required</p>
              </div>
              <ArrowRight className="h-4 w-4 text-indigo-500 transition-transform group-hover:translate-x-0.5" />
            </button>

            <button
              type="button"
              onClick={() => startDemo('teacher')}
              disabled={loading}
              className="group mt-3 flex w-full items-center gap-3 rounded-xl border border-slate-200 bg-white p-3.5 text-left transition hover:border-indigo-300 hover:shadow-md disabled:opacity-60"
            >
              <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-slate-700 to-slate-900 text-white shadow-sm">
                <Users className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-bold text-ink">Continue as demo teacher</p>
                <p className="text-[11px] text-muted">Sample classes · class gap reports</p>
              </div>
              <ArrowRight className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5" />
            </button>

            <p className="mt-7 text-center text-[11px] leading-relaxed text-slate-400">
              Answers and explanations are grounded only in your uploaded study material.
            </p>
          </div>
        </div>
      </div>

      {/* Right: brand + illustration */}
      <div className="relative hidden w-[46%] shrink-0 overflow-hidden bg-navy lg:flex lg:flex-col lg:justify-between lg:px-14 lg:py-12">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_25%_20%,rgba(99,102,241,0.55),transparent_45%),radial-gradient(circle_at_85%_75%,rgba(139,92,246,0.42),transparent_50%)]" />
        <div className="absolute inset-0 opacity-[0.08] [background-image:linear-gradient(rgba(255,255,255,.5)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.5)_1px,transparent_1px)] [background-size:42px_42px]" />

        <div className="relative">
          <Logo dark />
          <div className="mt-16 max-w-md">
            <p className="text-[12px] font-bold uppercase tracking-[0.18em] text-indigo-300">Know your gaps</p>
            <h2 className="mt-3 text-[34px] font-bold leading-[1.15] tracking-[-0.04em] text-white xl:text-[40px]">
              Find what you<br />don't know.
            </h2>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-indigo-100/80">
              Upload your syllabus and past papers. GapFinder AI diagnoses your weak topics and builds a revision plan that adapts as you improve.
            </p>
          </div>
        </div>

        <div className="relative flex flex-1 items-center justify-center py-6">
          <KnowledgeIllustration />
        </div>

        <div className="relative flex flex-wrap items-center gap-2">
          {['Upload material', 'Diagnose gaps', 'Revise smarter', 'Track improvement'].map((step) => (
            <span key={step} className="rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] font-medium text-indigo-100 backdrop-blur">
              {step}
            </span>
          ))}
        </div>
      </div>

      {/* Mobile illustration strip */}
      <div className="border-t border-slate-200 bg-white px-5 py-4 lg:hidden">
        <div className="mx-auto flex max-w-md items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-indigo-50 text-indigo-600"><Target className="h-4 w-4" /></div>
            <div>
              <p className="text-xs font-bold text-ink">Diagnose → Revise → Improve</p>
              <p className="text-[10px] text-slate-400">Powered by your own study material</p>
            </div>
          </div>
          <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-700">64% score</span>
        </div>
      </div>
    </div>
  );
}
