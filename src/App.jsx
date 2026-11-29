import { Navigate, Route, Routes } from 'react-router-dom';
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
import SettingsPage from './pages/SettingsPage';
import { LoadingBlock } from './components/ui';

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen bg-canvas p-8">
        <LoadingBlock />
      </div>
    );
  }
  return user ? children : <Navigate to="/login" replace />;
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
        <Route path="settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
