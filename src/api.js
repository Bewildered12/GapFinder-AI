import axios from 'axios';
import { demoApi } from './data/demoApi.js';

const DEMO_FLAG = 'gapfinder-demo-mode';

const api = axios.create({
  baseURL: import.meta.env?.VITE_API_URL || '/api',
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

export const isDemoMode = () => {
  try {
    return localStorage.getItem(DEMO_FLAG) === 'true';
  } catch {
    return false;
  }
};

export const setDemoMode = (enabled) => {
  try {
    if (enabled) localStorage.setItem(DEMO_FLAG, 'true');
    else localStorage.removeItem(DEMO_FLAG);
  } catch {
    // Ignore storage failures.
  }
};

// Always checks the real session, even if a stale demo flag is present. Used at
// startup so a signed-in account is never replaced by the sample dataset.
export const getLiveMe = () => api.get('/auth/me');

// Every request transparently resolves against the local demo dataset when
// demo mode is active, so the whole product works without the API.
const route = (live, demo, ...args) => (isDemoMode() ? demo(...args) : live(...args));

// Sign-in and sign-up always target the real account system. Demo mode is entered
// explicitly from the login screen, not by reusing these forms.
export const login = (username, password) => api.post('/auth/login', { username, password });

export const register = (payload) => api.post('/auth/register', payload);

// Kept for a future two-step sign-up flow; not exposed in the current UI.
export const registerStart = (payload) => route(
  () => api.post('/auth/register/start', payload),
  demoApi.registerStart,
  payload,
);

export const registerVerify = (token, otp) => route(
  () => api.post('/auth/register/verify', { token, otp }),
  demoApi.registerVerify,
  token,
  otp,
);

// Without a configured Google client, the button opens the demo Google profile.
// A real ID token always signs in to the live account system, even if a stale
// demo flag is still present from a previous session.
export const googleSignIn = (idToken) => {
  if (!idToken) return demoApi.googleSignIn(idToken);
  return api.post('/auth/google', { id_token: idToken });
};

export const logout = () => route(() => api.post('/auth/logout'), demoApi.logout);

// Schedules live account deletion with a 7-day grace period; clears demo data immediately.
export const deleteAccount = () => route(() => api.delete('/auth/me'), demoApi.deleteAccount);

export const getMe = () => route(() => api.get('/auth/me'), demoApi.getMe);

// Profile fields can be edited after sign-up; Google accounts have no phone
// until one is added here.
export const updateProfile = (payload) => route(
  () => api.patch('/auth/me', payload),
  demoApi.updateProfile,
  payload,
);

// Password changes are separate from profile details so the current password
// can be verified before the new hash is stored.
export const changePassword = (payload) => route(
  () => api.post('/auth/me/password', payload),
  demoApi.changePassword,
  payload,
);

export const uploadMaterial = (file, materialType, onUploadProgress) => {
  if (isDemoMode()) return demoApi.uploadMaterial(file, materialType);
  const formData = new FormData();
  formData.append('file', file);
  formData.append('material_type', materialType);
  return api.post('/materials/upload', formData, {
    onUploadProgress,
    headers: { 'Content-Type': undefined },
  });
};

export const getMaterials = () => route(() => api.get('/materials'), demoApi.getMaterials);
export const reindexMaterial = (id) => api.post(`/materials/${id}/reindex`);

export const deleteMaterial = (id) => route(
  () => api.delete(`/materials/${id}`),
  demoApi.deleteMaterial,
  id,
);

// Live topic rows are flat (`topic_name` + `parent_topic` by name), while the
// topic map UI renders the same nested tree the demo adapter provides. Convert
// the live payload once here so both modes give pages an identical shape.
const normaliseTopicTree = (topics) => {
  const rows = Array.isArray(topics) ? topics.filter(Boolean) : [];
  if (!rows.length) return [];

  // Already tree-shaped data (demo/local or future API shape).
  const looksFlat = rows.some((row) => row.topic_name || row.parent_topic);
  const looksTree = rows.some((row) => row.name && (row.children || row.kind));
  if (!looksFlat && looksTree) return rows;

  const parentNames = new Set(rows.map((row) => row?.topic_name).filter(Boolean));
  const childrenByParent = new Map();

  rows.forEach((row) => {
    if (!row?.parent_topic) return;
    if (!childrenByParent.has(row.parent_topic)) childrenByParent.set(row.parent_topic, []);
    childrenByParent.get(row.parent_topic).push(row);
  });

  // Guard against self-references and cycles in AI-generated topic names.
  const toNode = (row, kind, ancestors = new Set()) => {
    const name = row.topic_name || row.name || 'Untitled topic';
    const branch = new Set(ancestors);
    branch.add(name);
    return {
      id: row.id ?? `${name}-${kind}`,
      name,
      kind,
      description: row.description,
      reason: row.reason ?? row.description,
      status: row.status,
      mastery: row.mastery,
      examFrequency: row.exam_frequency ?? row.examFrequency ?? 0,
      importance: row.importance,
      children: (childrenByParent.get(name) || [])
        .filter((child) => child?.topic_name && !branch.has(child.topic_name))
        .map((child) => toNode(child, 'subtopic', branch)),
    };
  };

  // Orphaned rows still need to be visible rather than silently dropped.
  const roots = rows.filter(
    (row) => !row?.parent_topic || !parentNames.has(row.parent_topic) || row.parent_topic === row.topic_name,
  );
  if (!roots.length) return [];

  return [{
    id: 'syllabus',
    name: 'Your syllabus',
    kind: 'subject',
    code: '',
    weightage: 0,
    children: roots.map((row) => toNode(row, 'topic')),
  }];
};

export const knowledgeTree = ({ hierarchy, topics }) => {
  if (!hierarchy?.length) return normaliseTopicTree(topics);
  const nodes = new Map(hierarchy.map((node) => [node.id, { ...node, children: [] }]));
  const subjects = [];
  const other = [];
  nodes.forEach((node) => {
    const parent = nodes.get(node.parent);
    if (parent) parent.children.push(node);
    else if (node.kind === 'subject') subjects.push(node);
    else other.push(node);
  });
  if (other.length) subjects.push({ id: 'syllabus', kind: 'subject', name: 'Your syllabus', children: other });
  return subjects;
};

const mapResponse = (res) => ({
  ...res,
  data: { ...res.data, topics: knowledgeTree(res.data) },
});

const liveTopicMap = () => api.get('/topic-map').then(mapResponse);
const liveTopicMapRebuild = () => api.post('/topic-map/rebuild').then(mapResponse);
export const correctMap = (change) => api.patch('/topic-map', change).then(mapResponse);

export const getTopicMap = () => route(liveTopicMap, demoApi.getTopicMap);

export const rebuildTopicMap = () => route(liveTopicMapRebuild, demoApi.rebuildTopicMap);

// The live API stores questions as `question_text` + an A/B/C/D option map and
// answers as letters, while the quiz UI (and demo adapter) uses `text`, an
// option array and numeric indices. Normalise at the API boundary so pages
// never have to branch on the data source.
const OPTION_LETTERS = ['A', 'B', 'C', 'D'];

const optionIndex = (value) => {
  if (value === null || value === undefined || String(value).trim() === '') return -1;
  const text = String(value).trim().toUpperCase();
  if (/^[A-D]$/.test(text)) return text.charCodeAt(0) - 65;
  const index = Number(text);
  return Number.isInteger(index) && index >= 0 && index < OPTION_LETTERS.length ? index : -1;
};

const optionList = (options) => {
  if (Array.isArray(options)) return options.map(String);
  if (options && typeof options === 'object') {
    return OPTION_LETTERS.map((letter) => options[letter]).filter((value) => value !== undefined && value !== null).map(String);
  }
  return [];
};

const normaliseLiveQuestion = (question) => {
  const correctIndex = optionIndex(question.correct_answer);
  const studentIndex = optionIndex(question.student_answer);
  return {
    ...question,
    id: question.id,
    topic: question.topic || '',
    subtopic: question.subtopic || '',
    type: 'mcq',
    difficulty: question.difficulty || 'Medium',
    text: question.question_text ?? question.text ?? '',
    options: optionList(question.options),
    correctIndex,
    correctText: question.correctText ?? question.correct_answer,
    student_answer: studentIndex >= 0 ? String(studentIndex) : question.student_answer ?? '',
    is_correct: question.is_correct ?? false,
    citation: question.citation || '',
    explanation: question.explanation || '',
    hint: question.hint || '',
  };
};

export const normaliseLiveAttempt = (attempt) => {
  if (!attempt) return attempt;
  return {
    ...attempt,
    label: attempt.label || `Diagnostic ${attempt.id}`,
    date: attempt.date || attempt.completed_at || attempt.started_at,
    score: attempt.score ?? attempt.score_percent ?? 0,
    correct: attempt.correct ?? attempt.correct_answers ?? 0,
    total: attempt.total ?? attempt.total_questions ?? 0,
    questions: (attempt.questions || []).map(normaliseLiveQuestion),
  };
};

export const normaliseLiveResult = (result) => {
  const correctIndex = optionIndex(result.correct_answer);
  const studentIndex = optionIndex(result.student_answer);
  return {
    ...result,
    topic: result.topic || '',
    question_text: result.question_text ?? result.text ?? '',
    options: optionList(result.options),
    correct_answer: correctIndex >= 0 ? String(correctIndex) : result.correct_answer ?? '',
    student_answer: studentIndex >= 0 ? String(studentIndex) : result.student_answer ?? '',
    is_correct: !!result.is_correct,
    citation: result.citation || '',
    explanation: result.explanation || '',
  };
};

const liveQuizResponse = (request) => request.then((res) => ({
  ...res,
  data: { ...res.data, attempt: normaliseLiveAttempt(res.data.attempt) },
}));

const liveSubmitQuiz = async (attemptId, answers) => {
  // The UI records numeric option positions; the API validates A-D letters.
  const detail = await api.get(`/quiz/${attemptId}`);
  const questions = new Map(
    (detail.data?.attempt?.questions || []).map((question) => [String(question.id), question]),
  );
  const payload = Object.entries(answers || {}).reduce((acc, [id, value]) => {
    if (value === null || value === undefined || String(value).trim() === '') return acc;
    const isChoice = Boolean(questions.get(String(id))?.options);
    const index = isChoice ? optionIndex(value) : -1;
    acc[id] = index >= 0 ? OPTION_LETTERS[index] : String(value);
    return acc;
  }, {});
  const res = await api.post(`/quiz/${attemptId}/submit`, { answers: payload });
  return {
    ...res,
    data: {
      ...res.data,
      results: (res.data.results || []).map(normaliseLiveResult),
      attempt: normaliseLiveAttempt(res.data.attempt),
    },
  };
};

const liveQuizHistory = () => api.get('/quiz/history').then((res) => ({
  ...res,
  data: { ...res.data, attempts: (res.data.attempts || []).map(normaliseLiveAttempt) },
}));

export const generateQuiz = (numQuestions = 8) => route(
  () => liveQuizResponse(api.post('/quiz/generate', { num_questions: numQuestions })),
  demoApi.generateQuiz,
  numQuestions,
);

export const submitQuiz = (attemptId, answers) => route(
  () => liveSubmitQuiz(attemptId, answers),
  demoApi.submitQuiz,
  attemptId,
  answers,
);

export const getQuizHistory = () => route(liveQuizHistory, demoApi.getQuizHistory);

export const getQuiz = (attemptId) => route(
  () => liveQuizResponse(api.get(`/quiz/${attemptId}`)),
  demoApi.getQuiz,
  attemptId,
);

// Live responses use snake_case for generated analytics; normalise them to the
// camelCase shape used by the UI and by the demo adapter.
export const normaliseGapItem = (item) => ({
  ...item,
  scorePercent: item.scorePercent ?? item.score_percent ?? 0,
  priorityScore: item.priorityScore ?? item.priority_score ?? 0,
  examFrequency: item.examFrequency ?? item.exam_frequency ?? 0,
  totalQuestions: item.totalQuestions ?? item.total_questions ?? item.questions_attempted ?? 0,
  questionsAttempted: item.questionsAttempted ?? item.questions_attempted ?? item.total_questions ?? 0,
  currentScorePercent: item.currentScorePercent ?? item.current_score_percent ?? 0,
  historicalScorePercent: item.historicalScorePercent ?? item.historical_score_percent ?? null,
  assessmentAttempts: item.assessmentAttempts ?? item.assessment_attempts ?? 1,
  confidence: item.confidence || 'low',
  evidenceState: item.evidenceState ?? item.evidence_state ?? 'insufficient_evidence',
  confidentMastery: item.confidentMastery ?? item.confident_mastery ?? false,
  assessedInLatestAttempt: item.assessedInLatestAttempt ?? item.assessed_in_latest_attempt ?? true,
  weaknessGuardApplied: item.weaknessGuardApplied ?? item.weakness_guard_applied ?? false,
  subject: item.subject || '',
  accuracy: item.accuracy || [],
  suggestedActions: item.suggestedActions || [],
  wrongConcept: item.wrongConcept || '',
  citation: item.citation || '',
  importance: item.importance || (((item.examFrequency ?? item.exam_frequency ?? 0) >= 5) ? 'High' : 'Medium'),
});

const liveGapReport = () => api.get('/gap-report').then((res) => ({
  ...res,
  data: {
    ...res.data,
    gap_report: (res.data.gap_report || []).map(normaliseGapItem),
  },
}));

export const getGapReport = () => route(liveGapReport, demoApi.getGapReport);

export const createRevisionPlan = (availableDays, hoursPerDay) => route(
  () => api.post('/revision-plan', { available_days: availableDays, hours_per_day: hoursPerDay }),
  demoApi.createRevisionPlan,
  availableDays,
  hoursPerDay,
);

export const getRevisionPlan = () => route(
  () => api.get('/revision-plan'),
  demoApi.getRevisionPlan,
);

export const toggleTask = (key, done) => route(
  () => Promise.resolve({ data: { ok: true } }),
  demoApi.toggleTask,
  key,
  done,
);

export const getCompletedTasks = () => route(
  () => Promise.resolve({ data: { completed: {} } }),
  demoApi.getCompletedTasks,
);

export const formatSource = (source) => {
  const file = source.file || source.filename;
  const unit = /\.pptx$/i.test(file) ? 'Slide ' : 'p.';
  return [file, source.chapter, source.section, source.page && `${unit}${source.page}`].filter(Boolean).join(' · ');
};

export const explainTopic = (query) => route(
  () => api.post('/explain', { query }),
  demoApi.explainTopic,
  query,
);

const liveProgress = () => api.get('/progress').then((res) => {
  const progress = res.data.progress || {};
  const overall = progress.overall || {};
  const topicProgress = progress.topic_progress || progress.topicProgress || {};
  const latestScores = Object.values(topicProgress)
    .map((items) => (Array.isArray(items) && items.length
      ? (items[items.length - 1].score_percent ?? items[items.length - 1].score ?? 0)
      : null))
    .filter((value) => value !== null);
  const knowledgeScore = latestScores.length
    ? Math.round(latestScores.reduce((sum, value) => sum + value, 0) / latestScores.length)
    : 0;
  const attempts = (progress.attempts || []).map((attempt) => ({
    ...attempt,
    score: attempt.score ?? attempt.score_percent ?? 0,
    correct: attempt.correct ?? attempt.correct_answers ?? 0,
    total: attempt.total ?? attempt.total_questions ?? 0,
    date: attempt.date || attempt.completed_at,
  }));

  return {
    ...res,
    data: {
      ...res.data,
      progress: {
        ...progress,
        knowledgeScore: overall.knowledgeScore ?? knowledgeScore,
        overall: {
          ...overall,
          knowledgeScore: overall.knowledgeScore ?? knowledgeScore,
          totalTopics: overall.totalTopics ?? overall.total_topics ?? 0,
        },
        attempts,
      },
    },
  };
});

export const getProgress = () => route(liveProgress, demoApi.getProgress);

export const getRagInfo = () => route(() => api.get('/rag-info'), demoApi.getRagInfo);

// Teacher class reports. Codes are shared by teachers; students join explicitly.
export const getClasses = () => route(() => api.get('/classes'), demoApi.getClasses);

export const createClass = (name) => route(
  () => api.post('/classes', { name }),
  demoApi.createClass,
  name,
);

export const joinClass = (code) => route(
  () => api.post('/classes/join', { code }),
  demoApi.joinClass,
  code,
);

export const getClassReport = (classId) => route(
  () => api.get(`/classes/${classId}/gap-report`),
  demoApi.getClassReport,
  classId,
);

export default api;
