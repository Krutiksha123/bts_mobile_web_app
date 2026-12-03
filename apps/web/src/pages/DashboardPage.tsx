import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import type { DepartmentDto, EmployeeDto, Paginated } from '@bts/shared';
import { http } from '../api/client';
import { useAuth } from '../auth/AuthContext';

export function DashboardPage() {
  const { user, can } = useAuth();
  const emps = useQuery({
    queryKey: ['employees', 'dash'],
    queryFn: () => http.get<Paginated<EmployeeDto>>('/employees?status=ACTIVE&pageSize=200'),
    enabled: can('employees.read'),
  });
  const depts = useQuery({ queryKey: ['departments'], queryFn: () => http.get<DepartmentDto[]>('/departments') });

  const items = emps.data?.items ?? [];
  const monthAgo = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  const newJoiners = items.filter((e) => e.dateOfJoining >= monthAgo).length;

  return (
    <>
      <h1>Welcome, {user!.fullName.split(' ')[0]}</h1>
      <div className="stats">
        <div className="stat"><span>{user!.scope === 'SELF' ? 'My profile' : 'Active employees in view'}</span><b>{emps.data?.total ?? '—'}</b></div>
        <div className="stat"><span>New joiners (30 days)</span><b>{emps.data ? newJoiners : '—'}</b></div>
        <div className="stat"><span>Departments</span><b>{depts.data?.length ?? '—'}</b></div>
      </div>
      {user!.scope !== 'SELF' && depts.data && (
        <div className="card">
          <h3>Headcount by department</h3>
          <table>
            <thead><tr><th>Department</th><th>Head</th><th className="num">Active</th></tr></thead>
            <tbody>
              {depts.data.map((d) => (
                <tr key={d.id}><td>{d.name}</td><td>{d.headName ?? '—'}</td><td className="num">{d.employeeCount}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="card">
        <h3>Phase 1 build status</h3>
        <p className="muted">
          This release covers login, roles, the employee master and departments. Attendance, leave, tasks, projects,
          KPI, achievements, onboarding and MIS reports follow in the next stages.
        </p>
        {user!.employeeId && <Link to={`/employees/${user!.employeeId}`} className="btn ghost">View my profile</Link>}
      </div>
    </>
  );
}
