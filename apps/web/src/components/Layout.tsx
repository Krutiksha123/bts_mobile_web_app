import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { ROLE_LABELS, type Permission } from '@bts/shared';
import { useAuth } from '../auth/AuthContext';
import { NotificationBell } from './NotificationBell';

const NAV: { to: string; label: string; perm?: Permission; soon?: boolean; manager?: boolean }[] = [
  { to: '/', label: 'Dashboard' },
  { to: '/employees', label: 'Employees', perm: 'employees.read' },
  { to: '/attendance', label: 'Attendance' },
  { to: '/leave', label: 'Leave' },
  { to: '/tasks', label: 'Tasks', perm: 'tasks.read' },
  { to: '/projects', label: 'Projects', perm: 'projects.read' },
  { to: '/kpi', label: 'KPI & Performance', perm: 'kpi.read' },
  { to: '/achievements', label: 'Achievements' },
  { to: '/onboarding', label: 'Onboarding', manager: true },
  { to: '/reports', label: 'Reports & MIS', perm: 'reports.view', soon: true },
  { to: '/organisation', label: 'Departments', perm: 'org.read' },
  { to: '/users', label: 'Users & Roles', perm: 'users.manage' },
  { to: '/audit', label: 'Audit log', perm: 'audit.read' },
  { to: '/settings', label: 'Settings' },
];

export function Layout() {
  const { user, logout, can } = useAuth();
  const nav = useNavigate();
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">BuildINT <b>One</b></div>
        <nav>
          {NAV.filter((n) => (!n.perm || can(n.perm)) && (!n.manager || can('onboarding.manage') || user!.scope !== 'SELF')).map((n) => (
            <NavLink key={n.to} to={n.to} end={n.to === '/'} className={({ isActive }) => (isActive ? 'active' : '')}>
              {n.label}
              {n.soon && <span className="soon">soon</span>}
            </NavLink>
          ))}
        </nav>
      </aside>
      <div className="main">
        <header className="topbar">
          <div />
          <div className="who">
            <NotificationBell />
            <div>
              <strong>{user!.fullName}</strong>
              <small>{user!.roles.filter((r) => r !== 'EMPLOYEE' || user!.roles.length === 1).map((r) => ROLE_LABELS[r]).join(', ')}</small>
            </div>
            <NavLink to="/account/password" className="btn ghost">Password</NavLink>
            <button className="btn ghost" onClick={() => logout().then(() => nav('/', { replace: true }))}>Log out</button>
          </div>
        </header>
        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
