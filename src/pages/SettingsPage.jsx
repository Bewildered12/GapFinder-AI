import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  BookOpen,
  Check,
  Database,
  GraduationCap,
  Info,
  KeyRound,
  LogOut,
  Phone,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Target,
  Trash2,
} from 'lucide-react';
import { joinClass } from '../api';
import { useAuth } from '../contexts/AuthContext';
import { Card, Modal, PageHeader, SectionHeader, StatusBadge, Toast } from '../components/ui';
import { DEMO_USER, SUBJECTS } from '../data/demoData';

export default function SettingsPage() {
  const { user, demo, resetDemo, logout, updateProfile, deleteAccount } = useAuth();
  const isTeacher = user?.role === 'teacher';
  const navigate = useNavigate();
  const [toast, setToast] = useState(null);
  const [preferences, setPreferences] = useState({ reminders: true, citations: true, compact: false });
  const [phone, setPhone] = useState(user?.phone || '');
  const [savingPhone, setSavingPhone] = useState(false);
  const [classCode, setClassCode] = useState('');
  const [joiningClass, setJoiningClass] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (user) setPhone(user.phone || '');
  }, [user]);

  const savePhone = async (event) => {
    event.preventDefault();
    const value = phone.trim();
    if (value && !/^\+?[0-9][0-9\s()-]{6,20}$/.test(value)) {
      setToast({ tone: 'error', message: 'Enter a valid mobile number, for example +91 98765 43210.' });
      return;
    }
    setSavingPhone(true);
    try {
      const res = await updateProfile({ phone: value });
      setPhone(res.data.user?.phone || '');
      setToast({ tone: 'success', message: value ? 'Mobile number saved to your profile.' : 'Mobile number removed from your profile.' });
    } catch (err) {
      setToast({ tone: 'error', message: err.response?.data?.error || err.message || 'Could not save your mobile number.' });
    } finally {
      setSavingPhone(false);
    }
  };

  const handleJoinClass = async (event) => {
    event.preventDefault();
    if (!classCode.trim()) return;
    setJoiningClass(true);
    try {
      const res = await joinClass(classCode.trim());
      setToast({ tone: 'success', message: `Joined ${res.data.classroom?.name || 'the class'}. Your teacher now sees anonymous class gaps.` });
      setClassCode('');
    } catch (err) {
      setToast({ tone: 'error', message: err.response?.data?.error || err.message || 'Could not join that class.' });
    } finally {
      setJoiningClass(false);
    }
  };

  const reset = () => {
    const wasDemo = demo;
    resetDemo();
    setToast({
      tone: 'success',
      message: wasDemo
        ? 'Demo data reset to the original ECE sample dataset.'
        : 'Saved demo data cleared. You are still signed in to your account.',
    });
  };

  const signOut = async () => {
    await logout();
    navigate('/login');
  };

  const closeDelete = () => {
    if (deleting) return;
    setDeleteOpen(false);
    setConfirmText('');
  };

  const confirmDelete = async () => {
    if (confirmText.trim().toUpperCase() !== 'DELETE') return;
    setDeleting(true);
    try {
      await deleteAccount();
      setDeleteOpen(false);
      navigate('/login');
    } catch (err) {
      setToast({ tone: 'error', message: err.response?.data?.error || err.message || 'Could not delete the account.' });
      setDeleting(false);
    }
  };

  return (
    <div>
      <PageHeader
        kicker="Workspace preferences"
        title="Settings"
        subtitle={isTeacher ? 'Manage your teacher profile and account.' : 'Manage your profile and learning preferences.'}
      />

      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-5">
          <Card className="p-6">
            <SectionHeader
              title={isTeacher ? 'Teacher profile' : 'Student profile'}
              description={isTeacher ? 'Your account details' : (demo ? 'Your demo academic profile' : 'Your account profile')}
            />
            <div className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-100 bg-slate-50/60 p-4">
              <div className="grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-500 text-lg font-bold text-white shadow-md">
                {user?.initials || user?.username?.[0]?.toUpperCase() || 'S'}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-base font-bold text-ink">{user?.name || user?.username || 'Student'}</p>
                <p className="text-xs text-muted">{user?.email || 'No email on file'}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {isTeacher ? (
                    <span className="gf-badge-indigo"><GraduationCap className="h-3 w-3" /> Teacher account</span>
                  ) : demo ? (
                    <>
                      <span className="gf-badge-indigo"><GraduationCap className="h-3 w-3" /> {DEMO_USER.program}</span>
                      <span className="gf-badge-neutral">{DEMO_USER.semester}</span>
                      <StatusBadge status="medium" label="Demo account" />
                    </>
                  ) : (
                    <span className="gf-badge-neutral">{user?.provider === 'google' ? 'Google account' : 'Password account'}</span>
                  )}
                </div>
              </div>
            </div>
            {demo && !isTeacher && (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {[
                  { label: 'Target examination', value: DEMO_USER.exam },
                  { label: 'Exam date', value: DEMO_USER.examDate },
                ].map((item) => (
                  <div key={item.label} className="rounded-xl border border-slate-200 p-3.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{item.label}</p>
                    <p className="mt-1 text-xs font-semibold text-ink">{item.value}</p>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-6">
            <SectionHeader
              title="Contact details"
              description={user?.provider === 'google'
                ? 'Add a mobile number to complete your Google account'
                : 'Keep your mobile number up to date'}
            />
            <form onSubmit={savePhone} className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="min-w-0 flex-1">
                <label className="gf-label" htmlFor="profile-phone">Mobile number</label>
                <div className="relative">
                  <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="profile-phone"
                    className="gf-input !pl-10"
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                    placeholder="+91 98765 43210"
                    inputMode="tel"
                    autoComplete="tel"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={savingPhone || phone.trim() === (user?.phone || '')}
                className="gf-btn-indigo !py-2.5 text-xs"
              >
                {savingPhone ? 'Saving…' : 'Save number'}
              </button>
            </form>
            <p className="mt-2 text-[10px] leading-relaxed text-slate-400">
              {user?.provider === 'google'
                ? "Google signup doesn't ask for a phone number. Add one here whenever you're ready, or leave it blank."
                : 'Your number is saved to your account and can be changed here at any time.'}
            </p>
          </Card>

          {!isTeacher && (
            <Card className="p-6">
              <SectionHeader title="Join a class" description="Enter the code shared by your teacher" />
              <form onSubmit={handleJoinClass} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="min-w-0 flex-1">
                  <label className="gf-label" htmlFor="class-code">Class code</label>
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="class-code"
                      className="gf-input !pl-10 uppercase"
                      value={classCode}
                      onChange={(event) => setClassCode(event.target.value.toUpperCase())}
                      placeholder="e.g. ECE6A2"
                      maxLength={12}
                      autoComplete="off"
                    />
                  </div>
                </div>
                <button type="submit" disabled={joiningClass || !classCode.trim()} className="gf-btn-indigo !py-2.5 text-xs">
                  {joiningClass ? 'Joining…' : 'Join class'}
                </button>
              </form>
              <p className="mt-2 text-[10px] leading-relaxed text-slate-400">
                Your teacher sees only class-wide topic averages — never your individual answers.
              </p>
            </Card>
          )}

          {!isTeacher && (
          <Card className="p-6">
            <SectionHeader title="Subjects in your syllabus" description="Used to organise your topic map" />
            <div className="grid gap-2 sm:grid-cols-2">
              {demo ? SUBJECTS.map((subject) => (
                <div key={subject.id} className="flex items-center gap-3 rounded-xl border border-slate-100 bg-slate-50/60 p-3">
                  <div className="grid h-8 w-8 place-items-center rounded-lg bg-white text-indigo-600 shadow-sm ring-1 ring-slate-200"><BookOpen className="h-4 w-4" /></div>
                  <div className="min-w-0 flex-1"><p className="text-xs font-semibold text-ink">{subject.name}</p><p className="text-[10px] text-slate-400">{subject.code}</p></div>
                  <span className="gf-badge-neutral">{subject.weightage}%</span>
                </div>
              )) : (
                <p className="text-xs leading-relaxed text-muted sm:col-span-2">
                  Upload a syllabus to build your topic map. Your subjects will appear there.
                </p>
              )}
            </div>
          </Card>
          )}

          {!isTeacher && (
          <Card className="p-6">
            <SectionHeader title="Learning preferences" description="Personalise how GapFinder AI works for you" />
            <div className="divide-y divide-slate-100">
              {[
                { key: 'reminders', title: 'Revision reminders', description: 'Show notifications for upcoming study sessions', icon: Bell },
                { key: 'citations', title: 'Always show citations', description: 'Include source references with every explanation', icon: ShieldCheck },
                { key: 'compact', title: 'Compact dashboard', description: 'Fit more diagnostic information on screen', icon: Target },
              ].map((item) => (
                <div key={item.key} className="flex items-center gap-3 py-3.5">
                  <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-600"><item.icon className="h-4 w-4" /></div>
                  <div className="min-w-0 flex-1"><p className="text-xs font-semibold text-ink">{item.title}</p><p className="text-[11px] text-muted">{item.description}</p></div>
                  <button
                    onClick={() => setPreferences((prev) => ({ ...prev, [item.key]: !prev[item.key] }))}
                    className={`relative h-6 w-11 shrink-0 rounded-full transition ${preferences[item.key] ? 'bg-indigo-600' : 'bg-slate-300'}`}
                    aria-label={`Toggle ${item.title}`}
                  >
                    <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${preferences[item.key] ? 'left-[22px]' : 'left-0.5'}`} />
                  </button>
                </div>
              ))}
            </div>
          </Card>
          )}
        </div>

        <div className="space-y-5">
          <Card className="p-6">
            <SectionHeader
              title={demo ? 'Demo workspace' : 'Live workspace'}
              description={demo ? 'Explore the app with sample data' : 'Your work is saved to your account'}
            />
            <div className="rounded-xl border border-indigo-200 bg-gradient-to-br from-indigo-50 to-white p-4">
              <div className="flex items-center gap-2 text-xs font-bold text-indigo-800"><Sparkles className="h-4 w-4" /> {demo ? 'Sample dataset loaded' : 'Account active'}</div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-indigo-800/80">
                {demo
                  ? (isTeacher ? 'Two sample classes are loaded. Open a class gap report to see aggregated weak topics.' : '5 sources, 42 syllabus topics, 11 assessed topics, 4 diagnostic attempts and a 5-day revision plan.')
                  : (isTeacher ? `Signed in as ${user?.email || user?.username || 'your account'}. Manage classes and view aggregated class reports.` : `Signed in as ${user?.email || user?.username || 'your account'}. Your uploads, quizzes, and plans are stored with this account.`)}
              </p>
            </div>
            {demo && !isTeacher && (
              <button onClick={reset} className="gf-btn-secondary mt-4 w-full !py-2.5 text-xs"><RefreshCw className="h-3.5 w-3.5" /> Reset demo data</button>
            )}
            <button onClick={signOut} className="gf-btn-danger mt-2 w-full !py-2.5 text-xs"><LogOut className="h-3.5 w-3.5" /> {demo ? 'Exit demo workspace' : 'Sign out'}</button>
          </Card>

          <Card className="p-6 !border-red-200">
            <SectionHeader
              title="Delete account"
              description={demo ? 'Clear this demo account and its saved changes' : 'Deactivate now; permanently deleted after 7 days'}
            />
            <div className="rounded-xl border border-red-200 bg-red-50/60 p-4">
              <div className="flex items-center gap-2 text-xs font-bold text-red-800"><AlertTriangle className="h-4 w-4" /> {demo ? 'This cannot be undone' : 'You have 7 days to change your mind'}</div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-red-800/80">
                {demo
                  ? 'Your demo profile, uploads, quizzes, progress, and local changes will be cleared from this browser.'
                  : 'Your account is deactivated immediately and your study data is kept for 7 days. Sign in again before then to restore everything; after that it is permanently removed.'}
              </p>
            </div>
            <button onClick={() => setDeleteOpen(true)} className="gf-btn-danger mt-4 w-full !py-2.5 text-xs"><Trash2 className="h-3.5 w-3.5" /> Delete account</button>
          </Card>

          <Card className="p-6">
            <SectionHeader title="How the AI stays grounded" description="Trust and transparency" />
            <div className="space-y-3">
              {[
                { icon: Database, title: 'Retrieve', body: 'Your documents are chunked and ranked by relevance.' },
                { icon: ShieldCheck, title: 'Constrain', body: 'The model sees only retrieved passages, never open internet.' },
                { icon: Check, title: 'Cite', body: 'Every answer links back to chapter, section and page.' },
              ].map((item) => (
                <div key={item.title} className="flex gap-3 rounded-xl border border-slate-100 bg-slate-50/60 p-3">
                  <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white text-indigo-600 shadow-sm ring-1 ring-slate-200"><item.icon className="h-4 w-4" /></div>
                  <div><p className="text-xs font-bold text-ink">{item.title}</p><p className="mt-0.5 text-[11px] leading-relaxed text-muted">{item.body}</p></div>
                </div>
              ))}
            </div>
          </Card>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 text-[11px] leading-relaxed text-muted">
            <p className="flex items-center gap-1.5 font-semibold text-ink"><Info className="h-3.5 w-3.5 text-indigo-500" /> About this build</p>
            <p className="mt-1.5">GapFinder AI · v1.0 · React + Vite frontend with a Flask retrieval API. This workspace is running on local demo data.</p>
          </div>
        </div>
      </div>
      <Modal
        open={deleteOpen}
        onClose={closeDelete}
        title="Delete account?"
        description={demo ? 'This clears the demo account and cannot be undone.' : 'You can restore your account by signing in again within 7 days.'}
        footer={(
          <>
            <button type="button" onClick={closeDelete} disabled={deleting} className="gf-btn-secondary !py-2 text-xs">Cancel</button>
            <button
              type="button"
              onClick={confirmDelete}
              disabled={deleting || confirmText.trim().toUpperCase() !== 'DELETE'}
              className="gf-btn-danger !py-2 text-xs"
            >
              {deleting ? 'Deleting…' : 'Delete account'}
            </button>
          </>
        )}
      >
        <p className="text-xs leading-relaxed text-muted">
          Type <span className="font-bold text-ink">DELETE</span> to confirm. {demo
            ? 'This clears your demo profile and all saved demo changes in this browser.'
            : 'Your account will be deactivated now and permanently deleted after 7 days. Sign in before then to keep your uploads, quizzes, progress, and plans.'}
        </p>
        <input
          className="gf-input mt-3"
          value={confirmText}
          onChange={(event) => setConfirmText(event.target.value)}
          placeholder="DELETE"
          autoComplete="off"
        />
      </Modal>
      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
