import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import type { Permission } from '@bts/shared';
import { useAuth } from './auth/AuthContext';
import { Layout } from './components/Layout';
import { AttendancePage } from './pages/AttendancePage';
import { AuditPage } from './pages/AuditPage';
import { ChangePasswordPage } from './pages/ChangePasswordPage';
import { AchievementsPage } from './pages/AchievementsPage';
import { KpiDetailPage, KpiPage } from './pages/KpiPage';
import { ChecklistPage, OnboardingPage } from './pages/OnboardingPage';
import { ReviewPage } from './pages/ReviewPage';
import { ProjectDetailPage, ProjectsPage } from './pages/ProjectsPage';
import { TaskDetailPage } from './pages/TaskDetailPage';
import { TasksPage } from './pages/TasksPage';
import { DashboardPage } from './pages/DashboardPage';
import { EmployeeDetailPage } from './pages/EmployeeDetailPage';
import { EmployeeFormPage } from './pages/EmployeeFormPage';
import { EmployeesPage } from './pages/EmployeesPage';
import { LeavePage } from './pages/LeavePage';
import { LoginPage } from './pages/LoginPage';
import { OrgPage } from './pages/OrgPage';
import { SettingsPage } from './pages/SettingsPage';
import { UsersPage } from './pages/UsersPage';

// The MIS pages carry the chart library, so they load on first visit.
const ReportsPage = lazy(() => import('./pages/ReportsPage').then((m) => ({ default: m.ReportsPage })));
const ReportRunPage = lazy(() => import('./pages/ReportsPage').then((m) => ({ default: m.ReportRunPage })));

function Guard({ perm, children }: { perm?: Permission; children: React.JSX.Element }) {
  const { can } = useAuth();
  if (perm && !can(perm)) return <div className="card">You do not have access to this page.</div>;
  return children;
}

export default function App() {
  const { user, loading } = useAuth();
  if (loading) return <div className="center">Loading…</div>;
  if (!user) {
    return (
      <Routes>
        <Route path="*" element={<LoginPage />} />
      </Routes>
    );
  }
  if (user.mustChangePassword) return <ChangePasswordPage forced />;

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<DashboardPage />} />
        <Route path="employees" element={<Guard perm="employees.read"><EmployeesPage /></Guard>} />
        <Route path="employees/new" element={<Guard perm="employees.create"><EmployeeFormPage /></Guard>} />
        <Route path="employees/:id" element={<Guard perm="employees.read"><EmployeeDetailPage /></Guard>} />
        <Route path="employees/:id/edit" element={<Guard perm="employees.update"><EmployeeFormPage /></Guard>} />
        <Route path="organisation" element={<Guard perm="org.read"><OrgPage /></Guard>} />
        <Route path="users" element={<Guard perm="users.manage"><UsersPage /></Guard>} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="audit" element={<Guard perm="audit.read"><AuditPage /></Guard>} />
        <Route path="account/password" element={<ChangePasswordPage />} />
        <Route path="attendance" element={<AttendancePage />} />
        <Route path="leave" element={<LeavePage />} />
        <Route path="tasks" element={<Guard perm="tasks.read"><TasksPage /></Guard>} />
        <Route path="tasks/:id" element={<Guard perm="tasks.read"><TaskDetailPage /></Guard>} />
        <Route path="projects" element={<Guard perm="projects.read"><ProjectsPage /></Guard>} />
        <Route path="projects/:id" element={<Guard perm="projects.read"><ProjectDetailPage /></Guard>} />
        <Route path="kpi" element={<Guard perm="kpi.read"><KpiPage /></Guard>} />
        <Route path="kpi/:id" element={<Guard perm="kpi.read"><KpiDetailPage /></Guard>} />
        <Route path="performance/:id" element={<ReviewPage />} />
        <Route path="achievements" element={<AchievementsPage />} />
        <Route path="onboarding" element={<OnboardingPage />} />
        <Route path="onboarding/me" element={<ChecklistPage />} />
        <Route path="onboarding/:employeeId" element={<ChecklistPage />} />
        <Route path="reports" element={<Guard perm="reports.view"><Suspense fallback={<p className="muted">Loading…</p>}><ReportsPage /></Suspense></Guard>} />
        <Route path="reports/runs/:id" element={<Guard perm="reports.view"><Suspense fallback={<p className="muted">Loading…</p>}><ReportRunPage /></Suspense></Guard>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
