import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import type { DepartmentDto, EmployeeDto, LeaveBalanceDto, LeaveRequestDto, Paginated, RegisterRow } from '@bts/shared';
import { http } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { TodayCard } from '../components/TodayCard';
import { Balances } from './LeavePage';

export function DashboardPage() {
  const { user, can } = useAuth();
  const manager = user!.scope !== 'SELF';
  const reviewer = can('attendance.review') || can('attendance.manage');
  const approver = can('leave.approve') || can('leave.manage');

  const emps = useQuery({
    queryKey: ['employees', 'dash'],
    queryFn: () => http.get<Paginated<EmployeeDto>>('/employees?status=ACTIVE&pageSize=200'),
    enabled: manager,
  });
  const depts = useQuery({ queryKey: ['departments'], queryFn: () => http.get<DepartmentDto[]>('/departments'), enabled: manager });
  const register = useQuery({ queryKey: ['attendance', 'register', 'today'], queryFn: () => http.get<RegisterRow[]>('/attendance/register'), enabled: reviewer });
  const pendingLeave = useQuery({
    queryKey: ['leave', 'requests', 'approvals', 'PENDING'],
    queryFn: () => http.get<LeaveRequestDto[]>('/leave/requests?view=approvals&status=PENDING'),
    enabled: approver,
  });
  const balances = useQuery({ queryKey: ['leave', 'balances', 'me'], queryFn: () => http.get<LeaveBalanceDto[]>('/leave/balances/me'), enabled: !!user!.employeeId });

  const reg = register.data ?? [];
  const count = (...s: string[]) => reg.filter((r) => s.includes(r.day.status)).length;
  const monthAgo = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);

  return (
    <>
      <h1>Welcome, {user!.fullName.split(' ')[0]}</h1>
      {user!.employeeId && <TodayCard />}

      {reviewer && (
        <>
          <div className="page-head"><h3>Attendance today</h3><Link to="/attendance?tab=register">Open register</Link></div>
          <div className="stats">
            <div className="stat"><span>Present / working</span><b>{register.data ? count('PRESENT', 'WORKING', 'HALF_DAY', 'SHORT') : '—'}</b></div>
            <div className="stat"><span>Late</span><b>{register.data ? reg.filter((r) => r.day.isLate).length : '—'}</b></div>
            <div className="stat"><span>On leave</span><b>{register.data ? count('ON_LEAVE', 'HALF_DAY_LEAVE') : '—'}</b></div>
            <div className="stat"><span>Not marked</span><b>{register.data ? count('NOT_MARKED', 'ABSENT') : '—'}</b></div>
          </div>
        </>
      )}

      {approver && (
        <div className="card">
          <div className="row between">
            <h3>Leave waiting for you</h3>
            <Link to="/leave?tab=approvals">Review</Link>
          </div>
          {!pendingLeave.data?.length ? <p className="muted">Nothing pending.</p> : (
            <ul className="plain">
              {pendingLeave.data.slice(0, 5).map((r) => (
                <li key={r.id}>{r.employee.fullName} · {r.leaveType.name} · {r.days} day{r.days === 1 ? '' : 's'} from {r.startDate}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {user!.employeeId && balances.data && (
        <>
          <div className="page-head"><h3>My leave balance</h3><Link to="/leave">Apply for leave</Link></div>
          <Balances balances={balances.data} />
        </>
      )}

      {manager && (
        <div className="stats">
          <div className="stat"><span>Active employees in view</span><b>{emps.data?.total ?? '—'}</b></div>
          <div className="stat"><span>New joiners (30 days)</span><b>{emps.data ? emps.data.items.filter((e) => e.dateOfJoining >= monthAgo).length : '—'}</b></div>
          <div className="stat"><span>Departments</span><b>{depts.data?.length ?? '—'}</b></div>
        </div>
      )}
    </>
  );
}
