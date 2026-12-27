import {
  DEMO_USER,
  attempts as seedAttempts,
  chatKnowledge,
  demoClasses,
  demoClassReports,
  gapReport,
  materials as seedMaterials,
  quizQuestions,
  revisionPlan as seedPlan,
  topicTree,
  trend,
  topicProgress,
} from './demoData.js';

const STORAGE_KEY = 'gapfinder-demo-state-v1';
const USER_KEY = 'gapfinder-demo-user-v1';
const REGISTRATION_KEY = 'gapfinder-demo-registration-v1';
const wait = (ms = 260) => new Promise((resolve) => setTimeout(resolve, ms));
const clone = (value) => JSON.parse(JSON.stringify(value));

const defaults = () => ({
  materials: clone(seedMaterials),
  attempts: clone(seedAttempts),
  plan: clone(seedPlan),
  quizAttempts: [],
  completedTasks: {},
  chatMessages: [],
  users: [],
  classes: clone(demoClasses),
});

function readState() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return defaults();
    const parsed = JSON.parse(stored);
    return {
      ...defaults(),
      ...parsed,
      materials: parsed.materials?.length ? parsed.materials : clone(seedMaterials),
      attempts: parsed.attempts?.length ? parsed.attempts : clone(seedAttempts),
      plan: parsed.plan || clone(seedPlan),
      users: Array.isArray(parsed.users) ? parsed.users : [],
      classes: parsed.classes?.length ? parsed.classes : clone(demoClasses),
    };
  } catch {
    return defaults();
  }
}

function writeState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage may be unavailable; the demo still works in memory for the session.
  }
}

function update(mutator) {
  const state = readState();
  const result = mutator(state);
  writeState(state);
  return result;
}

export function getActiveDemoUser() {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY)) || DEMO_USER;
  } catch {
    return DEMO_USER;
  }
}

export function setActiveDemoUser(user) {
  try {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch {
    // Ignore storage failures; the current session still has the user in memory.
  }
}

export function clearActiveDemoUser() {
  try {
    localStorage.removeItem(USER_KEY);
  } catch {
    // Ignore storage failures.
  }
}

function readPendingRegistration() {
  try {
    return JSON.parse(localStorage.getItem(REGISTRATION_KEY));
  } catch {
    return null;
  }
}

function clearPendingRegistration() {
  try {
    localStorage.removeItem(REGISTRATION_KEY);
  } catch {
    // Ignore storage failures.
  }
}

function simpleHash(text) {
  let hash = 0;
  for (let index = 0; index < text.length; index += 1) {
    hash = (hash * 31 + text.charCodeAt(index)) | 0;
  }
  return `simple-${(hash >>> 0).toString(16)}`;
}

async function hashPassword(text) {
  if (globalThis.crypto?.subtle) {
    try {
      const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
      return `sha256-${Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, '0')).join('')}`;
    } catch {
      // Fall through to the non-secure-context hash below.
    }
  }
  return simpleHash(text);
}

function initialsFor(name) {
  const parts = String(name || 'Student').trim().split(/\s+/).slice(0, 2);
  return parts.map((part) => part[0]?.toUpperCase() || '').join('') || 'AM';
}

function makeDemoUser(profile, provider = 'password') {
  const role = profile.role || 'student';
  return {
    ...DEMO_USER,
    id: Date.now(),
    name: profile.name,
    fullName: profile.name,
    username: profile.username,
    email: profile.email,
    phone: profile.phone || '',
    rollNumber: role === 'student' ? (profile.rollNumber || '') : '',
    teacherIdNumber: role === 'teacher' ? (profile.teacherIdNumber || '') : '',
    course: profile.course || '',
    semester: profile.semester || '',
    department: profile.department || '',
    initials: initialsFor(profile.name),
    passwordHash: profile.passwordHash,
    provider,
    authProvider: provider,
    emailVerified: provider !== 'password',
    role,
  };
}

async function prepareRegistration(payload = {}) {
  const name = String(payload.name || '').trim();
  const username = String(payload.username || '').trim();
  const phone = String(payload.phone || '').trim();
  const email = String(payload.email || '').trim().toLowerCase();
  const password = String(payload.password || '');
  const role = String(payload.role || 'student').trim().toLowerCase();
  const rollNumber = String(payload.rollNumber ?? payload.roll_number ?? '').trim();
  const teacherIdNumber = String(payload.teacherIdNumber ?? payload.teacher_id_number ?? '').trim();
  const course = String(payload.course || '').trim();
  const semester = String(payload.semester || '').trim();
  const department = String(payload.department || '').trim();

  if (!name || !username || !phone || !email || !password || !payload.confirmPassword) {
    throw new Error('Please complete every field.');
  }
  if (!['student', 'teacher'].includes(role)) throw new Error('Choose either a student or teacher account.');
  if (name.length < 2) throw new Error('Name must be at least 2 characters.');
  if (!/^[A-Za-z0-9_.-]{3,30}$/.test(username)) {
    throw new Error('Username must be 3-30 characters and use only letters, numbers, dots, hyphens, or underscores.');
  }
  if (password !== payload.confirmPassword) throw new Error('Passwords do not match.');
  if (password.length < 8) throw new Error('Password must be at least 8 characters.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter a valid email address.');
  if (!/^\+?[\d\s()-]{7,18}$/.test(phone)) throw new Error('Enter a valid mobile number.');
  if (role === 'student' && !/^[A-Za-z0-9][A-Za-z0-9 /_.-]{1,39}$/.test(rollNumber)) {
    throw new Error('Roll number must be 2-40 characters and use letters, numbers, spaces, slashes, dots, hyphens, or underscores.');
  }
  if (role === 'teacher' && !/^[A-Za-z0-9][A-Za-z0-9 /_.-]{1,39}$/.test(teacherIdNumber)) {
    throw new Error('Teacher ID number must be 2-40 characters and use letters, numbers, spaces, slashes, dots, hyphens, or underscores.');
  }
  if (course && !/^[A-Za-z0-9][A-Za-z0-9 .,&()/-]{1,119}$/.test(course)) {
    throw new Error('Class/course must be 2-120 characters and use letters, numbers, spaces, dots, commas, ampersands, hyphens, slashes, or parentheses.');
  }
  if (semester && !/^[A-Za-z0-9][A-Za-z0-9 ._-]{0,39}$/.test(semester)) {
    throw new Error('Semester must be 1-40 characters and use letters, numbers, spaces, dots, hyphens, or underscores.');
  }
  if (department && !/^[A-Za-z0-9][A-Za-z0-9 .,&()/-]{1,119}$/.test(department)) {
    throw new Error('Department must be 2-120 characters and use letters, numbers, spaces, dots, commas, ampersands, hyphens, slashes, or parentheses.');
  }

  return { name, username, phone, email, password, passwordHash: await hashPassword(password), role, rollNumber, teacherIdNumber, course, semester, department };
}

function assertNoDuplicateUser(profile) {
  const users = readState().users || [];
  if (users.some((user) => user.username?.toLowerCase() === profile.username.toLowerCase())) {
    throw new Error('Username is already registered.');
  }
  if (users.some((user) => user.email?.toLowerCase() === profile.email)) {
    throw new Error('Email is already registered.');
  }
  if (users.some((user) => user.phone === profile.phone)) {
    throw new Error('Mobile number is already registered.');
  }
  if (profile.rollNumber && users.some((user) => user.rollNumber === profile.rollNumber)) {
    throw new Error('Roll number is already registered.');
  }
  if (profile.teacherIdNumber && users.some((user) => user.teacherIdNumber === profile.teacherIdNumber)) {
    throw new Error('Teacher ID number is already registered.');
  }
}

export function resetDemoState() {
  writeState(defaults());
  clearActiveDemoUser();
  clearPendingRegistration();
}

export const demoApi = {
  getMe: async () => {
    await wait(80);
    return { data: { user: getActiveDemoUser() } };
  },
  getClasses: async () => {
    await wait(180);
    return { data: { classes: clone(readState().classes || []) } };
  },
  createClass: async (name = '') => {
    await wait(280);
    const trimmed = String(name).trim();
    if (trimmed.length < 2 || trimmed.length > 120) {
      throw new Error('Class name must be 2-120 characters.');
    }
    const code = Math.random().toString(36).slice(2, 8).toUpperCase();
    const classroom = { id: Date.now(), name: trimmed, code, studentCount: 0, createdAt: new Date().toISOString() };
    update((state) => { state.classes = [...(state.classes || []), classroom]; });
    return { data: { classroom: clone(classroom) } };
  },
  joinClass: async (code = '') => {
    await wait(240);
    const target = String(code).trim().toUpperCase();
    const classroom = (readState().classes || []).find((item) => item.code === target);
    if (!classroom) throw new Error('No class found for that code.');
    update((state) => {
      state.classes = (state.classes || []).map((item) => (
        item.code === target ? { ...item, studentCount: item.studentCount + 1 } : item
      ));
    });
    return { data: { message: `Joined ${classroom.name}`, classroom: clone(classroom) } };
  },
  getClassReport: async (classId) => {
    await wait(240);
    const classroom = (readState().classes || []).find((item) => String(item.id) === String(classId));
    if (!classroom) throw new Error('Class not found.');
    const report = demoClassReports[classId] || { summary: { students: classroom.studentCount, studentsAssessed: 0, topics: 0, weakTopics: 0, averageMastery: 0 }, gap_report: [] };
    return { data: { classroom: clone(classroom), ...clone(report) } };
  },
  updateProfile: async (payload = {}) => {
    await wait(180);
    const active = getActiveDemoUser();
    if (!active) throw new Error('Login required');

    const updates = {};
    if ('name' in payload || 'fullName' in payload || 'full_name' in payload) {
      const name = String(payload.name ?? payload.fullName ?? payload.full_name ?? '').trim();
      if (name.length < 2 || name.length > 120) throw new Error('Name must be 2-120 characters.');
      updates.name = name;
      updates.fullName = name;
      updates.initials = initialsFor(name);
    }
    if ('username' in payload) {
      const username = String(payload.username || '').trim();
      if (!/^[A-Za-z0-9_.-]{3,30}$/.test(username)) {
        throw new Error('Username must be 3-30 characters and use only letters, numbers, dots, hyphens, or underscores.');
      }
      updates.username = username;
    }
    if ('phone' in payload) {
      const phone = String(payload.phone || '').trim();
      if (phone && !/^\+?[0-9][0-9\s()-]{6,20}$/.test(phone)) {
        throw new Error('Enter a valid mobile number.');
      }
      updates.phone = phone;
    }
    if ('rollNumber' in payload || 'roll_number' in payload) {
      const rollNumber = String(payload.rollNumber ?? payload.roll_number ?? '').trim();
      if (active.role === 'student' && !/^[A-Za-z0-9][A-Za-z0-9 /_.-]{1,39}$/.test(rollNumber)) {
        throw new Error('Roll number must be 2-40 characters and use letters, numbers, spaces, slashes, dots, hyphens, or underscores.');
      }
      updates.rollNumber = active.role === 'student' ? rollNumber : '';
    }
    if ('teacherIdNumber' in payload || 'teacher_id_number' in payload) {
      const teacherIdNumber = String(payload.teacherIdNumber ?? payload.teacher_id_number ?? '').trim();
      if (active.role === 'teacher' && !/^[A-Za-z0-9][A-Za-z0-9 /_.-]{1,39}$/.test(teacherIdNumber)) {
        throw new Error('Teacher ID number must be 2-40 characters and use letters, numbers, spaces, slashes, dots, hyphens, or underscores.');
      }
      updates.teacherIdNumber = active.role === 'teacher' ? teacherIdNumber : '';
    }
    if ('course' in payload) {
      const course = String(payload.course || '').trim();
      if (course && !/^[A-Za-z0-9][A-Za-z0-9 .,&()/-]{1,119}$/.test(course)) {
        throw new Error('Class/course must be 2-120 characters and use letters, numbers, spaces, dots, commas, ampersands, hyphens, slashes, or parentheses.');
      }
      updates.course = course;
    }
    if ('semester' in payload) {
      const semester = String(payload.semester || '').trim();
      if (semester && !/^[A-Za-z0-9][A-Za-z0-9 ._-]{0,39}$/.test(semester)) {
        throw new Error('Semester must be 1-40 characters and use letters, numbers, spaces, dots, hyphens, or underscores.');
      }
      updates.semester = semester;
    }
    if ('department' in payload) {
      const department = String(payload.department || '').trim();
      if (department && !/^[A-Za-z0-9][A-Za-z0-9 .,&()/-]{1,119}$/.test(department)) {
        throw new Error('Department must be 2-120 characters and use letters, numbers, spaces, dots, commas, ampersands, hyphens, slashes, or parentheses.');
      }
      updates.department = department;
    }

    const updated = { ...active, ...updates };
    const users = readState().users || [];
    if (updated.username !== active.username && users.some(
      (user) => user.id !== active.id && user.username?.toLowerCase() === updated.username.toLowerCase(),
    )) {
      throw new Error('Username is already registered.');
    }
    if (updated.phone && users.some(
      (user) => user.id !== active.id && user.phone === updated.phone,
    )) {
      throw new Error('Mobile number is already registered.');
    }
    if (updated.rollNumber && users.some(
      (user) => user.id !== active.id && user.rollNumber === updated.rollNumber,
    )) {
      throw new Error('Roll number is already registered.');
    }
    if (updated.teacherIdNumber && users.some(
      (user) => user.id !== active.id && user.teacherIdNumber === updated.teacherIdNumber,
    )) {
      throw new Error('Teacher ID number is already registered.');
    }

    setActiveDemoUser(updated);
    if (users.some((user) => user.id === active.id)) {
      update((state) => {
        state.users = (state.users || []).map((user) => (
          user.id === active.id ? { ...user, ...updates } : user
        ));
      });
    }
    return { data: { message: 'Profile updated', user: updated } };
  },
  changePassword: async (payload = {}) => {
    await wait(240);
    const active = getActiveDemoUser();
    if (!active) throw new Error('Login required');
    if (active.authProvider === 'google' || active.provider === 'google') {
      throw new Error('Google accounts sign in with Google; password changes are unavailable.');
    }

    const currentPassword = String(payload.currentPassword ?? payload.current_password ?? '');
    const newPassword = String(payload.newPassword ?? payload.new_password ?? '');
    const confirmPassword = String(payload.confirmPassword ?? payload.confirm_password ?? '');
    if (!currentPassword || !newPassword || !confirmPassword) {
      throw new Error('Current, new, and confirm password are required.');
    }
    if (!active.passwordHash) {
      throw new Error('This demo profile has no password. Create a demo account to try password changes.');
    }
    if (await hashPassword(currentPassword) !== active.passwordHash) {
      throw new Error('Current password is incorrect.');
    }
    if (newPassword !== confirmPassword) throw new Error('Passwords do not match.');
    if (newPassword.length < 8 || newPassword.length > 128) {
      throw new Error('Password must be 8-128 characters.');
    }
    if (newPassword === currentPassword) {
      throw new Error('New password must be different from your current password.');
    }

    const passwordHash = await hashPassword(newPassword);
    setActiveDemoUser({ ...active, passwordHash });
    update((state) => {
      state.users = (state.users || []).map((user) => (
        user.id === active.id ? { ...user, passwordHash } : user
      ));
    });
    return { data: { message: 'Password updated' } };
  },
  login: async (username = '', password = '') => {
    await wait(400);
    const identifier = String(username).trim().toLowerCase();
    const passwordHash = await hashPassword(String(password));
    const users = readState().users || [];
    const match = users.find((user) => (
      (user.username?.toLowerCase() === identifier || user.email?.toLowerCase() === identifier)
      && user.passwordHash === passwordHash
    ));
    if (match) {
      setActiveDemoUser(match);
      return { data: { user: match, message: 'Signed in' } };
    }
    return { data: { user: getActiveDemoUser(), message: 'Signed in to demo' } };
  },
  register: async (payload = {}) => {
    await wait(520);
    const profile = await prepareRegistration(payload);
    assertNoDuplicateUser(profile);
    const user = makeDemoUser(profile);
    update((state) => {
      state.users = [...(state.users || []), user];
    });
    setActiveDemoUser(user);
    return { data: { message: 'Account created', user } };
  },
  // Two-step registration challenge used by the sign-up verification screen.
  registerStart: async (payload = {}) => {
    await wait(620);
    const profile = await prepareRegistration(payload);
    assertNoDuplicateUser(profile);

    const code = String(Math.floor(100000 + Math.random() * 900000));
    const token = `demo-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const { password: _password, ...storedProfile } = profile;
    try {
      localStorage.setItem(REGISTRATION_KEY, JSON.stringify({
        ...storedProfile,
        code,
        expiresAt: Date.now() + 10 * 60 * 1000,
      }));
    } catch {
      // Registration still works for this session even if storage is blocked.
    }
    return {
      data: {
        message: 'Verification code generated',
        token,
        email: profile.email,
        devOtp: code,
        expiresIn: 600,
      },
    };
  },
  registerVerify: async (token, otp) => {
    await wait(700);
    const pending = readPendingRegistration();
    if (!pending || !token || !String(token).startsWith('demo-')) {
      throw new Error('Verification session expired. Start registration again.');
    }
    if (pending.expiresAt < Date.now()) {
      clearPendingRegistration();
      throw new Error('That code has expired. Request a new one.');
    }
    if (String(otp) !== pending.code) throw new Error('Incorrect verification code.');

    const user = makeDemoUser(pending);
    update((state) => {
      state.users = [...(state.users || []), user];
    });
    setActiveDemoUser(user);
    clearPendingRegistration();
    return { data: { message: 'Account verified', user } };
  },
  googleSignIn: async () => {
    await wait(520);
    const user = makeDemoUser(
      {
        name: DEMO_USER.username,
        username: 'alex.morgan.google',
        email: 'alex.morgan@gmail.com',
        phone: '',
      },
      'google',
    );
    setActiveDemoUser(user);
    return { data: { user, message: 'Signed in with Google (demo)' } };
  },
  logout: async () => {
    await wait(120);
    clearActiveDemoUser();
    return { data: { message: 'Signed out of demo' } };
  },
  deleteAccount: async () => {
    await wait(320);
    resetDemoState();
    return { data: { message: 'Account deleted' } };
  },

  getMaterials: async () => {
    await wait();
    return { data: { materials: readState().materials } };
  },
  uploadMaterial: async (file, materialType) => {
    await wait(500);
    const id = Date.now();
    const labels = {
      syllabus: 'Syllabus',
      textbook: 'Textbook chapter',
      notes: 'Personal notes',
      past_paper: 'Past paper',
    };
    const material = {
      id,
      filename: file?.name || 'Untitled document.pdf',
      materialType,
      typeLabel: labels[materialType] || 'Study material',
      size: file?.size || 0,
      pages: Math.max(1, Math.round((file?.size || 500000) / 42000)),
      uploadedAt: new Date().toISOString(),
      status: 'processing',
      chunkCount: 0,
      topicsDetected: 0,
      extracted: 12,
      description: 'Queued for text extraction and indexing',
      analysis: null,
    };
    update((state) => {
      state.materials = [material, ...state.materials];
    });
    setTimeout(() => {
      update((state) => {
        const target = state.materials.find((m) => m.id === id);
        if (target) {
          target.status = 'indexed';
          target.extracted = 100;
          target.chunkCount = Math.max(18, Math.round((file?.size || 500000) / 9000));
          target.topicsDetected = Math.max(3, Math.round((file?.size || 500000) / 110000));
          target.description = 'Text extracted and indexed for retrieval';
          target.analysis = {
            filename: target.filename,
            fileSize: target.size,
            pages: target.pages,
            pagesIndexed: target.pages,
            topicsFound: target.topicsDetected,
            chunksCreated: target.chunkCount,
            status: 'indexed',
          };
        }
      });
    }, 1600);
    return { data: { message: 'Upload started', material } };
  },
  deleteMaterial: async (id) => {
    await wait(200);
    update((state) => {
      state.materials = state.materials.filter((m) => m.id !== id);
    });
    return { data: { message: 'Material removed' } };
  },

  getTopicMap: async () => {
    await wait();
    return { data: { topics: topicTree } };
  },
  rebuildTopicMap: async () => {
    await wait(900);
    return { data: { message: 'Topic map rebuilt from 5 sources', topics: topicTree } };
  },

  generateQuiz: async (numQuestions = 8) => {
    await wait(900);
    const count = Math.max(1, Math.min(numQuestions, quizQuestions.length));
    const attempt = {
      id: Date.now(),
      started_at: new Date().toISOString(),
      completed_at: null,
      total_questions: count,
      correct_answers: 0,
      score_percent: 0,
      questions: clone(quizQuestions.slice(0, count)).map((q) => ({
        ...q,
        options: q.options || [],
      })),
    };
    update((state) => {
      state.quizAttempts = [attempt, ...state.quizAttempts];
    });
    return { data: { message: 'Quiz generated', attempt } };
  },
  submitQuiz: async (attemptId, answers) => {
    await wait(1100);
    const state = readState();
    const stored = state.quizAttempts.find((a) => a.id === attemptId);
    const questions = stored?.questions || clone(quizQuestions);
    const results = questions.map((q) => {
      const studentAnswer = answers?.[String(q.id)] ?? '';
      let isCorrect = false;
      if (q.type === 'mcq') {
        isCorrect = String(studentAnswer) === String(q.correctIndex);
      } else if (q.type === 'numerical') {
        const normalised = String(studentAnswer).trim().toLowerCase();
        isCorrect = (q.accepted || [String(q.correctText)]).includes(normalised);
      } else {
        const text = String(studentAnswer).trim().toLowerCase();
        isCorrect = text.length >= 40 && (text.includes('bit') || text.includes('snr') || text.includes('symbol'));
      }
      return {
        question_id: q.id,
        topic: q.topic,
        question_text: q.text,
        options: q.options,
        correct_answer: q.type === 'mcq' ? String(q.correctIndex) : q.type === 'numerical' ? String(q.correctText) : 'Model answer',
        student_answer: studentAnswer,
        is_correct: isCorrect,
        explanation: q.explanation,
        citation: q.citation,
      };
    });
    const correct = results.filter((r) => r.is_correct).length;
    const score = Math.round((correct / questions.length) * 100);
    const attempt = {
      id: attemptId,
      started_at: stored?.started_at || new Date().toISOString(),
      completed_at: new Date().toISOString(),
      total_questions: questions.length,
      correct_answers: correct,
      score_percent: score,
      questions: questions.map((q) => {
        const result = results.find((r) => r.question_id === q.id);
        return { ...q, student_answer: result.student_answer, is_correct: result.is_correct };
      }),
    };
    update((draft) => {
      draft.quizAttempts = draft.quizAttempts.map((a) => (a.id === attemptId ? attempt : a));
      draft.attempts = [
        {
          id: attemptId,
          label: `Diagnostic ${draft.attempts.length + 1}`,
          date: attempt.completed_at,
          score,
          correct,
          total: questions.length,
          topics: new Set(questions.map((q) => q.topic)).size,
          focus: 'Mixed topic assessment',
        },
        ...draft.attempts,
      ];
    });
    return { data: { message: 'Quiz submitted', score, correct, total: questions.length, results, attempt } };
  },
  getQuizHistory: async () => {
    await wait(200);
    const state = readState();
    return {
      data: {
        attempts: [...state.attempts, ...state.quizAttempts.filter((a) => a.completed_at).map((a) => ({
          id: a.id,
          label: 'Diagnostic (demo)',
          date: a.completed_at,
          score_percent: a.score_percent,
          correct_answers: a.correct_answers,
          total_questions: a.total_questions,
        }))],
      },
    };
  },
  getQuiz: async (attemptId) => {
    await wait(220);
    const state = readState();
    const attempt = state.quizAttempts.find((a) => a.id === attemptId);
    if (!attempt) {
      return { data: { attempt: { id: attemptId, questions: [] } } };
    }
    return { data: { attempt } };
  },

  getGapReport: async () => {
    await wait(420);
    return { data: { gap_report: gapReport, attempt_id: 4 } };
  },
  createRevisionPlan: async (days, hoursPerDay) => {
    await wait(1000);
    const source = gapReport.filter((r) => r.status !== 'strong').slice(0, 6);
    const perDay = Math.max(30, Math.round(hoursPerDay * 60));
    const plan = {
      summary: `Your ${days}-day plan allocates ${Math.round(hoursPerDay * 60)} minutes per day to weak, high-frequency topics first. Strong topics stay in a light review rotation.`,
      availableDays: days,
      hoursPerDay,
      totalHours: Math.round(days * hoursPerDay * 10) / 10,
      generatedAt: new Date().toISOString(),
      tips: seedPlan.tips,
      days: Array.from({ length: Math.min(days, 14) }, (_, index) => {
        const picks = source.slice(index % source.length).concat(source.slice(0, index % source.length)).slice(0, 3);
        const baseMinutes = Math.floor(perDay / picks.length);
        return {
          day: index + 1,
          date: `Day ${index + 1}`,
          focus: picks[0]?.topic || 'Consolidation',
          sessions: picks.map((item, i) => ({
            topic: item.topic,
            duration: baseMinutes + (i === 0 ? perDay - baseMinutes * picks.length : 0),
            activity: item.status === 'weak' ? `Deep study: ${item.wrongConcept}` : `Practice problems: ${item.topic}`,
            priority: item.status === 'weak' ? 'High' : 'Medium',
          })),
        };
      }),
    };
    update((state) => {
      state.plan = plan;
      state.completedTasks = {};
    });
    return { data: { plan, plan_id: 1 } };
  },
  getRevisionPlan: async () => {
    await wait(300);
    return { data: { plan: readState().plan } };
  },
  toggleTask: async (key, done) => {
    await wait(100);
    update((state) => {
      state.completedTasks[key] = done;
    });
    return { data: { ok: true } };
  },
  getCompletedTasks: async () => {
    await wait(80);
    return { data: { completed: readState().completedTasks } };
  },

  explainTopic: async (query) => {
    await wait(800);
    const text = String(query || '').toLowerCase();
    const match = chatKnowledge.find((item) => item.keywords.some((word) => text.includes(word)));
    if (!match) {
      return {
        data: {
          answer: `I couldn't find **${query}** in your uploaded materials. GapFinder AI only answers from your syllabus, notes, textbook chapters, and past papers — it does not invent information. Try one of the suggested topics, or upload a source that covers this question.`,
          grounded: false,
          sources: [],
          related: chatKnowledge.slice(0, 3).map((item) => item.title),
        },
      };
    }
    return { data: { answer: match.answer, grounded: true, sources: match.sources, related: match.related } };
  },

  getProgress: async () => {
    await wait(320);
    const state = readState();
    const currentWeak = gapReport.filter((r) => r.status === 'weak').length;
    const currentMedium = gapReport.filter((r) => r.status === 'medium').length;
    const currentStrong = gapReport.filter((r) => r.status === 'strong').length;
    return {
      data: {
        progress: {
          overall: {
            knowledgeScore: 64,
            totalTopics: gapReport.length,
            currentWeak,
            currentMedium,
            currentStrong,
            scoreChange: 22,
          },
          trend,
          topic_progress: topicProgress,
          attempts: state.attempts,
          masteredTopics: ['Op-Amp Circuits', 'Hamming Code', 'Ohm’s Law & Power'],
          needsRevision: gapReport.filter((r) => r.status === 'weak').map((r) => r.topic),
        },
      },
    };
  },
  getRagInfo: async () => {
    await wait(100);
    return { data: { grounded: true, sourcesIndexed: 5, chunks: 441 } };
  },
};
