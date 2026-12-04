import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { weightedKpiScore, type AchievementDto, type DepartmentDto, type EmployeeDto, type KpiDto, type LeaveBalanceDto, type LeaveRequestDto, type OnboardingDto, type OnboardingSummaryDto, type Paginated, type RegisterRow, type TaskDto, type TaskSummaryDto } from '@bts/shared';
import { http } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { TodayCard } from '../components/TodayCard';
import { Progress, TaskTable, localToday } from '../components/work';
import { ApiError } from '../api/client';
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

  const myTasks = useQuery({
    queryKey: ['tasks', 'list', 'dash-mine'],
    queryFn: () => http.get<TaskDto[]>('/tasks?view=mine&status=open'),
    enabled: !!user!.employeeId && can('tasks.read'),
  });
  const teamTasks = useQuery({
    queryKey: ['tasks', 'summary', 'team'],
    queryFn: () => http.get<TaskSummaryDto>('/tasks/summary?view=team'),
    enabled: manager && can('tasks.read'),
  });

  const myKpis = useQuery({ queryKey: ['kpis', 'mine'], queryFn: () => http.get<KpiDto[]>('/kpis?view=mine'), enabled: !!user!.employeeId });
  const myOnboarding = useQuery({
    queryKey: ['onboarding', 'detail', 'me'],
    queryFn: () => http.get<OnboardingDto>('/onboarding/me'),
    enabled: !!user!.employeeId,
    retry: (n, e) => !(e instanceof ApiError && e.status === 404) && n < 2,
  });
  const openOnboarding = useQuery({
    queryKey: ['onboarding', 'list', 'open'],
    queryFn: () => http.get<OnboardingSummaryDto[]>('/onboarding?status=open'),
    enabled: can('onboarding.manage'),
  });
  const pendingAchievements = useQuery({
    queryKey: ['achievements', 'review'],
    queryFn: () => http.get<AchievementDto[]>('/achievements?view=review'),
    enabled: can('achievements.review'),
  });
  const currentKpis = myKpis.data?.filter((k) => k.status === 'ACTIVE' && k.periodStart <= localToday() && k.periodEnd >= localToday()) ?? [];

  const reg = register.data ?? [];
  const count = (...s: string[]) => reg.filter((r) => s.includes(r.day.status)).length;
  const monthAgo = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);

  return (
    <>
      <h1>Welcome, {user!.fullName.split(' ')[0]}</h1>
      {user!.employeeId && <TodayCard />}

      {myOnboarding.data && !myOnboarding.data.completedAt && (
        <div className="card">
          <div className="row between"><h3>Your joining checklist</h3><Link to="/onboarding/me">Open</Link></div>
          <Progress value={myOnboarding.data.percent} label={`${myOnboarding.data.done} of ${myOnboarding.data.total} done`} />
        </div>
      )}

      {!!currentKpis.length && (
        <div className="card">
          <div className="row between"><h3>My KPIs this period</h3><Link to="/kpi">Details</Link></div>
          <Progress value={weightedKpiScore(currentKpis)} label={`Weighted score ${weightedKpiScore(currentKpis) ?? '—'}%`} />
        </div>
      )}

      {(!!pendingAchievements.data?.length || !!openOnboarding.data?.length) && (
        <div className="stats">
          {!!pendingAchievements.data?.length && <div className="stat"><span>Achievements to review</span><b>{pendingAchievements.data.length}</b><Link className="small" to="/achievements?tab=review">Review</Link></div>}
          {!!openOnboarding.data?.length && (
            <div className="stat"><span>People onboarding</span><b>{openOnboarding.data.length}</b>
              <small className="muted">{openOnboarding.data.reduce((a, c) => a + c.overdue, 0)} overdue items</small><Link className="small" to="/onboarding">Open</Link></div>
          )}
        </div>
      )}

      {user!.employeeId && myTasks.data && (
        <>
          <div className="page-head"><h3>My open tasks</h3><Link to="/tasks">All tasks</Link></div>
          <div className="card flush"><TaskTable tasks={myTasks.data.slice(0, 6)} showOwner={false} empty="No open tasks. Nice." /></div>
        </>
      )}

      {manager && teamTasks.data && (
        <>
          <div className="page-head"><h3>Team tasks</h3><Link to="/tasks?tab=team">Open team tasks</Link></div>
          <div className="stats">
            <div className="stat"><span>Open</span><b>{teamTasks.data.notStarted + teamTasks.data.inProgress + teamTasks.data.blocked + teamTasks.data.submitted}</b></div>
            <div className="stat"><span>Overdue</span><b className={teamTasks.data.overdue ? 'warn' : ''}>{teamTasks.data.overdue}</b></div>
            <div className="stat"><span>Blocked</span><b>{teamTasks.data.blocked}</b></div>
            <div className="stat"><span>No update today</span><b>{teamTasks.data.noUpdateToday}</b></div>
            {can('tasks.assign') && <div className="stat"><span>Updates to review</span><b>{teamTasks.data.updatesToReview}</b><Link className="small" to="/tasks?tab=review">Review</Link></div>}
          </div>
        </>
      )}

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
