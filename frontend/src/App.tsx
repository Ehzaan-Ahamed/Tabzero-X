import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ToastProvider } from './contexts/ToastContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { AppShell } from './components/layout/AppShell';
import { LandingPage } from './pages/LandingPage';
import { LoginPage, RegisterPage } from './pages/AuthPages';
import { WorkspacePage } from './pages/WorkspacePage';
import { BrowserPage } from './pages/BrowserPage';
import { ResearchPage } from './pages/ResearchPage';
import { VaultPage } from './pages/VaultPage';
import { SessionsPage } from './pages/SessionsPage';
import { ReadingPage } from './pages/ReadingPage';
import { CollectionsPage } from './pages/CollectionsPage';
import { TeamPage } from './pages/TeamPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { IntegrationsPage } from './pages/IntegrationsPage';
import { AutomationsPage } from './pages/AutomationsPage';
import { DeveloperPage } from './pages/DeveloperPage';
import { AdminPage } from './pages/AdminPage';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen os-backdrop flex items-center justify-center text-xs font-mono text-ink-muted">
        Initializing TABZERO X...
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route
                path="/app"
                element={
                  <ProtectedRoute>
                    <AppShell />
                  </ProtectedRoute>
                }
              >
                <Route index element={<WorkspacePage />} />
                <Route path="browser" element={<BrowserPage />} />
                <Route path="research" element={<ResearchPage />} />
                <Route path="vault" element={<VaultPage />} />
                <Route path="sessions" element={<SessionsPage />} />
                <Route path="reading" element={<ReadingPage />} />
                <Route path="collections" element={<CollectionsPage />} />
                <Route path="team" element={<TeamPage />} />
                <Route path="analytics" element={<AnalyticsPage />} />
                <Route path="integrations" element={<IntegrationsPage />} />
                <Route path="automations" element={<AutomationsPage />} />
                <Route path="developer" element={<DeveloperPage />} />
                <Route path="admin" element={<AdminPage />} />
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
