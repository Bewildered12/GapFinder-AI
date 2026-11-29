import axios from 'axios';
import { demoApi } from './data/demoApi';

const DEMO_FLAG = 'gapfinder-demo-mode';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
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

// Every request transparently resolves against the local demo dataset when the
// judge/demo session is active, so the whole product works without the API.
const route = (live, demo, ...args) => (isDemoMode() ? demo(...args) : live(...args));

export const login = (username, password) => route(
  () => api.post('/auth/login', { username, password }),
  demoApi.login,
  username,
  password,
);

export const register = (username, email, password) => route(
  () => api.post('/auth/register', { username, email, password }),
  demoApi.register,
  username,
  email,
  password,
);

export const logout = () => route(() => api.post('/auth/logout'), demoApi.logout);

export const getMe = () => route(() => api.get('/auth/me'), demoApi.getMe);

export const uploadMaterial = (file, materialType) => {
  if (isDemoMode()) return demoApi.uploadMaterial(file, materialType);
  const formData = new FormData();
  formData.append('file', file);
  formData.append('material_type', materialType);
  return api.post('/materials/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
};

export const getMaterials = () => route(() => api.get('/materials'), demoApi.getMaterials);

export const deleteMaterial = (id) => route(
  () => api.delete(`/materials/${id}`),
  demoApi.deleteMaterial,
  id,
);

export const getTopicMap = () => route(() => api.get('/topic-map'), demoApi.getTopicMap);

export const rebuildTopicMap = () => route(
  () => api.post('/topic-map/rebuild'),
  demoApi.rebuildTopicMap,
);

export const generateQuiz = (numQuestions = 10) => route(
  () => api.post('/quiz/generate', { num_questions: numQuestions }),
  demoApi.generateQuiz,
  numQuestions,
);

export const submitQuiz = (attemptId, answers) => route(
  () => api.post(`/quiz/${attemptId}/submit`, { answers }),
  demoApi.submitQuiz,
  attemptId,
  answers,
);

export const getQuizHistory = () => route(() => api.get('/quiz/history'), demoApi.getQuizHistory);

export const getQuiz = (attemptId) => route(
  () => api.get(`/quiz/${attemptId}`),
  demoApi.getQuiz,
  attemptId,
);

export const getGapReport = () => route(() => api.get('/gap-report'), demoApi.getGapReport);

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

export const explainTopic = (query) => route(
  () => api.post('/explain', { query }),
  demoApi.explainTopic,
  query,
);

export const getProgress = () => route(() => api.get('/progress'), demoApi.getProgress);

export const getRagInfo = () => route(() => api.get('/rag-info'), demoApi.getRagInfo);

export default api;
