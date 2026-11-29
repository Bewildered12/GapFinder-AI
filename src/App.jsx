import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './contexts/AuthContext';
import Layout from './components/Layout';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import UploadPage from './pages/UploadPage';
import TopicMapPage from './pages/TopicMapPage';
import QuizPage from './pages/QuizPage';
import GapReportPage from './pages/GapReportPage';
import RevisionPlanPage from './pages/RevisionPlanPage';
import ExplainPage from './pages/ExplainPage';
import ProgressPage from './pages/ProgressPage';

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600"></div>
      </div>
    );
  }
  return user ? children : <Navigate to="/login" />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="upload" element={<UploadPage />} />
        <Route path="topic-map" element={<TopicMapPage />} />
        <Route path="quiz" element={<QuizPage />} />
        <Route path="gap-report" element={<GapReportPage />} />
        <Route path="revision-plan" element={<RevisionPlanPage />} />
        <Route path="explain" element={<ExplainPage />} />
        <Route path="progress" element={<ProgressPage />} />
      </Route>
    </Routes>
  );
}
