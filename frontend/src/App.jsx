import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from './context/AuthContext.jsx';
import { ThemeProvider } from './context/ThemeContext.jsx';
import { ProtectedRoute } from './components/ProtectedRoute.jsx';
import { DashboardLayout } from './layouts/DashboardLayout.jsx';

import { LoginPage } from './pages/LoginPage.jsx';
import { RegisterPage } from './pages/RegisterPage.jsx';
import { ProjectsPage } from './pages/ProjectsPage.jsx';
import { ProjectOverviewPage } from './pages/ProjectOverviewPage.jsx';
import { ApiKeysPage } from './pages/ApiKeysPage.jsx';
import { EndpointsPage } from './pages/EndpointsPage.jsx';
import { DeliveriesPage } from './pages/DeliveriesPage.jsx';
import { AiAssistantPage } from './pages/AiAssistantPage.jsx';
import { SettingsPage } from './pages/SettingsPage.jsx';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10000,
      retry: 1,
    },
  },
});

export function App() {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              {/* Public Auth Views (1-2) */}
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />

              {/* Authenticated Console Views (3-8) */}
              <Route element={<ProtectedRoute />}>
                <Route element={<DashboardLayout />}>
                  <Route path="/projects" element={<ProjectsPage />} />
                  <Route path="/projects/:projectId" element={<ProjectOverviewPage />} />
                  <Route path="/projects/:projectId/keys" element={<ApiKeysPage />} />
                  <Route path="/projects/:projectId/endpoints" element={<EndpointsPage />} />
                  <Route path="/projects/:projectId/deliveries" element={<DeliveriesPage />} />
                  <Route path="/projects/:projectId/ai" element={<AiAssistantPage />} />
                  <Route path="/settings" element={<SettingsPage />} />
                </Route>
              </Route>

              <Route path="/" element={<Navigate to="/projects" replace />} />
              <Route path="*" element={<Navigate to="/projects" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}

export default App;
