import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  AtSign,
  Bell,
  BookOpen,
  Check,
  Database,
  Eye,
  EyeOff,
  GraduationCap,
  IdCard,
  Info,
  KeyRound,
  LockKeyhole,
  LogOut,
  Phone,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Target,
  Trash2,
  UserRound,
} from 'lucide-react';
import { changePassword, joinClass } from '../api';
import { useAuth } from '../contexts/AuthContext';
import { Card, Modal, PageHeader, SectionHeader, StatusBadge, Toast } from '../components/ui';
import { DEMO_USER, SUBJECTS } from '../data/demoData';

export default function SettingsPage() {
  const { user, demo, resetDemo, logout, updateProfile, deleteAccount } = useAuth();
  const isTeacher = user?.role === 'teacher';
  const isGoogle = user?.provider === 'google' || user?.authProvider === 'google';
  const navigate = useNavigate();
  const [toast, setToast] = useState(null);
  const [preferences, setPreferences] = useState({ reminders: true, citations: true, compact: false });
  const [profile, setProfile] = useState({
    name: user?.name || user?.fullName || user?.username || '',
    username: user?.username || '',
    phone: user?.phone || '',
    rollNumber: user?.rollNumber || '',
    teacherIdNumber: user?.teacherIdNumber || '',
    course: user?.course || '',
    semester: user?.semester || '',
    department: user?.department || '',
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const [password, setPassword] = useState({ current: '', next: '', confirm: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [classCode, setClassCode] = useState('');
  const [joiningClass, setJoiningClass] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!user) return;
    setProfile({
      name: user.name || user.fullName || user.username || '',
      username: user.username || '',
      phone: user.phone || '',
      rollNumber: user.rollNumber || '',
      teacherIdNumber: user.teacherIdNumber || '',
      course: user.course || '',
      semester: user.semester || '',
      department: user.department || '',
    });
    setPassword({ current: '', next: '', confirm: '' });
  }, [user]);

  const savedName = user?.name || user?.fullName || user?.username || '';
  const profileUnchanged = profile.name.trim() === savedName
    && profile.username.trim() === (user?.username || '')
    && profile.phone.trim() === (user?.phone || '')
    && profile.rollNumber.trim() === (user?.rollNumber || '')
    && profile.teacherIdNumber.trim() === (user?.teacherIdNumber || '')
    && profile.course.trim() === (user?.course || '')
    && profile.semester.trim() === (user?.semester || '')
    && profile.department.trim() === (user?.department || '');

  const saveProfile = async (event) => {
    event.preventDefault();
    const name = profile.name.trim();
    const username = profile.username.trim();
    const phone = profile.phone.trim();
    const rollNumber = profile.rollNumber.trim();
    const teacherIdNumber = profile.teacherIdNumber.trim();
    const course = profile.course.trim();
    const semester = profile.semester.trim();
    const department = profile.department.trim();
    if (name.length < 2 || name.length > 120) {
      setToast({ tone: 'error', message: 'Name must be 2-120 characters.' });
      return;
    }
    if (!/^[A-Za-z0-9_.-]{3,30}$/.test(username)) {
      setToast({ tone: 'error', message: 'Username must be 3-30 characters and use only letters, numbers, dots, hyphens, or underscores.' });
      return;
    }
    if (phone && !/^\+?[0-9][0-9\s()-]{6,20}$/.test(phone)) {
      setToast({ tone: 'error', message: 'Enter a valid mobile number, for example +91 98765 43210.' });
      return;
    }
    if (isTeacher && !/^[A-Za-z0-9][A-Za-z0-9 /_.-]{1,39}$/.test(teacherIdNumber)) {
      setToast({ tone: 'error', message: 'Teacher ID number must be 2-40 characters and use letters, numbers, spaces, slashes, dots, hyphens, or underscores.' });
      return;
    }
    if (!isTeacher && !/^[A-Za-z0-9][A-Za-z0-9 /_.-]{1,39}$/.test(rollNumber)) {
      setToast({ tone: 'error', message: 'Roll number must be 2-40 characters and use letters, numbers, spaces, slashes, dots, hyphens, or underscores.' });
      return;
    }
    if (course && !/^[A-Za-z0-9][A-Za-z0-9 .,&()/-]{1,119}$/.test(course)) {
      setToast({ tone: 'error', message: 'Class/course must be 2-120 characters and use letters, numbers, spaces, dots, commas, ampersands, hyphens, slashes, or parentheses.' });
      return;
    }
    if (semester && !/^[A-Za-z0-9][A-Za-z0-9 ._-]{0,39}$/.test(semester)) {
      setToast({ tone: 'error', message: 'Semester must be 1-40 characters and use letters, numbers, spaces, dots, hyphens, or underscores.' });
      return;
    }
    if (department && !/^[A-Za-z0-9][A-Za-z0-9 .,&()/-]{1,119}$/.test(department)) {
      setToast({ tone: 'error', message: 'Department must be 2-120 characters and use letters, numbers, spaces, dots, commas, ampersands, hyphens, slashes, or parentheses.' });
      return;
    }
    setSavingProfile(true);
    try {
      const res = await updateProfile({ name, username, phone, rollNumber, teacherIdNumber, course, semester, department });
      const saved = res.data.user || {};
      setProfile({
        name: saved.name || saved.fullName || saved.username || name,
        username: saved.username || username,
        phone: saved.phone || '',
        rollNumber: saved.rollNumber || '',
        teacherIdNumber: saved.teacherIdNumber || '',
        course: saved.course || '',
        semester: saved.semester || '',
        department: saved.department || '',
      });
      setToast({ tone: 'success', message: 'Your profile has been updated.' });
    } catch (err) {
      setToast({ tone: 'error', message: err.response?.data?.error || err.message || 'Could not save your profile.' });
    } finally {
      setSavingProfile(false);
    }
  };

  const savePassword = async (event) => {
    event.preventDefault();
    if (password.next !== password.confirm) {
      setToast({ tone: 'error', message: 'Passwords do not match.' });
      return;
    }
    if (password.next.length < 8 || password.next.length > 128) {
      setToast({ tone: 'error', message: 'Password must be 8-128 characters.' });
      return;
    }
    setSavingPassword(true);
    try {
      await changePassword({
        currentPassword: password.current,
        newPassword: password.next,
        confirmPassword: password.confirm,
      });
      setPassword({ current: '', next: '', confirm: '' });
      setShowPassword(false);
      setToast({ tone: 'success', message: 'Your password has been changed.' });
    } catch (err) {
      setToast({ tone: 'error', message: err.response?.data?.error || err.message || 'Could not change your password.' });
    } finally {
      setSavingPassword(false);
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
                    <span className="gf-badge-neutral">{isGoogle ? 'Google account' : 'Password account'}</span>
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
              title="Edit profile"
              description={isTeacher
                ? 'Update your display name, username, mobile number, teacher ID number, and department.'
                : 'Update your display name, username, mobile number, roll number, class/course, and semester.'}
            />
            <form onSubmit={saveProfile} className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label className="gf-label" htmlFor="profile-name">Full name</label>
                <div className="relative">
                  <UserRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="profile-name"
                    className="gf-input !pl-10"
                    value={profile.name}
                    onChange={(event) => setProfile((prev) => ({ ...prev, name: event.target.value }))}
                    placeholder="Your full name"
                    maxLength={120}
                    autoComplete="name"
                  />
                </div>
              </div>
              <div>
                <label className="gf-label" htmlFor="profile-username">Username</label>
                <div className="relative">
                  <AtSign className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="profile-username"
                    className="gf-input !pl-10"
                    value={profile.username}
                    onChange={(event) => setProfile((prev) => ({ ...prev, username: event.target.value }))}
                    placeholder="your_username"
                    maxLength={30}
                    autoComplete="username"
                  />
                </div>
              </div>
              <div>
                <label className="gf-label" htmlFor="profile-phone">Mobile number</label>
                <div className="relative">
                  <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="profile-phone"
                    className="gf-input !pl-10"
                    value={profile.phone}
                    onChange={(event) => setProfile((prev) => ({ ...prev, phone: event.target.value }))}
                    placeholder="+91 98765 43210"
                    inputMode="tel"
                    autoComplete="tel"
                  />
                </div>
              </div>
              <div>
                <label className="gf-label" htmlFor="profile-id-number">
                  {isTeacher ? 'Teacher ID number' : 'Roll number'}
                </label>
                <div className="relative">
                  <IdCard className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="profile-id-number"
                    className="gf-input !pl-10"
                    value={isTeacher ? profile.teacherIdNumber : profile.rollNumber}
                    onChange={(event) => setProfile((prev) => (
                      isTeacher
                        ? { ...prev, teacherIdNumber: event.target.value }
                        : { ...prev, rollNumber: event.target.value }
                    ))}
                    placeholder={isTeacher ? 'FAC-ECE-014' : 'ECE-2026-042'}
                    autoComplete="off"
                  />
                </div>
              </div>
              {isTeacher ? (
                <div className="sm:col-span-2">
                  <label className="gf-label" htmlFor="profile-department">Department</label>
                  <div className="relative">
                    <BookOpen className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="profile-department"
                      className="gf-input !pl-10"
                      value={profile.department}
                      onChange={(event) => setProfile((prev) => ({ ...prev, department: event.target.value }))}
                      placeholder="Electronics & Communication Engineering"
                      autoComplete="organization-title"
                    />
                  </div>
                </div>
              ) : (
                <>
                  <div>
                    <label className="gf-label" htmlFor="profile-course">Class / Course</label>
                    <div className="relative">
                      <BookOpen className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        id="profile-course"
                        className="gf-input !pl-10"
                        value={profile.course}
                        onChange={(event) => setProfile((prev) => ({ ...prev, course: event.target.value }))}
                        placeholder="B.Tech ECE"
                        autoComplete="organization-title"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="gf-label" htmlFor="profile-semester">Semester</label>
                    <div className="relative">
                      <GraduationCap className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        id="profile-semester"
                        className="gf-input !pl-10"
                        value={profile.semester}
                        onChange={(event) => setProfile((prev) => ({ ...prev, semester: event.target.value }))}
                        placeholder="Semester VI"
                        autoComplete="off"
                      />
                    </div>
                  </div>
                </>
              )}
              <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2">
                <p className="max-w-md text-[10px] leading-relaxed text-slate-400">
                  Your username must be 3-30 characters. {isTeacher ? 'Teacher ID number is required; department is optional.' : 'Roll number is required; class/course and semester are optional.'}
                </p>
                <button
                  type="submit"
                  disabled={savingProfile || profileUnchanged}
                  className="gf-btn-indigo !py-2.5 text-xs"
                >
                  {savingProfile ? 'Saving…' : 'Save profile'}
                </button>
              </div>
            </form>
          </Card>

          <Card className="p-6">
            <SectionHeader
              title="Password"
              description={isGoogle ? 'Managed by your Google account' : 'Change it after confirming your current password'}
            />
            {isGoogle ? (
              <p className="mt-3 rounded-xl border border-slate-100 bg-slate-50/60 p-4 text-[11px] leading-relaxed text-muted">
                You sign in with Google, so your password is managed there. Password changes are not available for this account.
              </p>
            ) : (
              <form onSubmit={savePassword} className="mt-4 grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="gf-label" htmlFor="current-password">Current password</label>
                  <div className="relative">
                    <LockKeyhole className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="current-password"
                      className="gf-input !pl-10 !pr-10"
                      type={showPassword ? 'text' : 'password'}
                      value={password.current}
                      onChange={(event) => setPassword((prev) => ({ ...prev, current: event.target.value }))}
                      autoComplete="current-password"
                    />
                  </div>
                </div>
                <div>
                  <label className="gf-label" htmlFor="new-password">New password</label>
                  <div className="relative">
                    <LockKeyhole className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="new-password"
                      className="gf-input !pl-10 !pr-10"
                      type={showPassword ? 'text' : 'password'}
                      value={password.next}
                      onChange={(event) => setPassword((prev) => ({ ...prev, next: event.target.value }))}
                      placeholder="At least 8 characters"
                      autoComplete="new-password"
                    />
                  </div>
                </div>
                <div>
                  <label className="gf-label" htmlFor="confirm-password">Confirm new password</label>
                  <div className="relative">
                    <LockKeyhole className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="confirm-password"
                      className="gf-input !pl-10 !pr-10"
                      type={showPassword ? 'text' : 'password'}
                      value={password.confirm}
                      onChange={(event) => setPassword((prev) => ({ ...prev, confirm: event.target.value }))}
                      autoComplete="new-password"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((visible) => !visible)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      aria-label={showPassword ? 'Hide passwords' : 'Show passwords'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2">
                  <p className="max-w-md text-[10px] leading-relaxed text-slate-400">
                    Use 8-128 characters. You will stay signed in after changing it.
                  </p>
                  <button
                    type="submit"
                    disabled={savingPassword || !password.current || !password.next || !password.confirm}
                    className="gf-btn-indigo !py-2.5 text-xs"
                  >
                    {savingPassword ? 'Updating…' : 'Change password'}
                  </button>
                </div>
              </form>
            )}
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
