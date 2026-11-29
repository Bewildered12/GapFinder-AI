import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

// Auth
export const login = (username, password) =>
  api.post('/auth/login', { username, password });

export const register = (username, email, password) =>
  api.post('/auth/register', { username, email, password });

export const logout = () => api.post('/auth/logout');

export const getMe = () => api.get('/auth/me');

// Materials
export const uploadMaterial = (file, materialType) => {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('material_type', materialType);
  return api.post('/materials/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
};

export const getMaterials = () => api.get('/materials');

export const deleteMaterial = (id) => api.delete(`/materials/${id}`);

// Topic Map
export const getTopicMap = () => api.get('/topic-map');

export const rebuildTopicMap = () => api.post('/topic-map/rebuild');

// Quiz
export const generateQuiz = (numQuestions = 10) =>
  api.post('/quiz/generate', { num_questions: numQuestions });

export const submitQuiz = (attemptId, answers) =>
  api.post(`/quiz/${attemptId}/submit`, { answers });

export const getQuizHistory = () => api.get('/quiz/history');

export const getQuiz = (attemptId) => api.get(`/quiz/${attemptId}`);

// Gap Report
export const getGapReport = () => api.get('/gap-report');

// Revision Plan
export const createRevisionPlan = (availableDays, hoursPerDay) =>
  api.post('/revision-plan', {
    available_days: availableDays,
    hours_per_day: hoursPerDay,
  });

export const getRevisionPlan = () => api.get('/revision-plan');

// Explain
export const explainTopic = (query) => api.post('/explain', { query });

// Progress
export const getProgress = () => api.get('/progress');

// Info
export const getRagInfo = () => api.get('/rag-info');

export default api;
