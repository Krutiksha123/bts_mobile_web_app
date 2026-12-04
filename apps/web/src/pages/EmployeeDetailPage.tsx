import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { ROLE_LABELS, type AttendanceMonth, type EmployeeDto, type LeaveBalanceDto } from '@bts/shared';
import { http } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { MonthTable } from './AttendancePage';
import { Balances } from './LeavePage';

export function EmployeeDetailPage() {
  const { id } = useParams();
  const { can, user } = useAuth();
  const qc = useQueryClient();
  const emp = useQuery({ queryKey: ['employee', id], queryFn: () => http.get<EmployeeDto>(`/employees/${id}`) });
  const reports = useQuery({
    queryKey: ['employee', id, 'reports'],
    queryFn: () => http.get<EmployeeDto[]>(`/employees/${id}/direct-reports`),
  });
  const isSelfId = id === user!.employeeId;
  const canAttendance = can('attendance.review') || can('attendance.manage');
  const canLeave = can('leave.approve') || can('leave.manage');
  const attendance = useQuery({
    queryKey: ['attendance', 'employee', id],
    queryFn: () => http.get<AttendanceMonth>(isSelfId ? '/attendance/me' : `/attendance/employees/${id}`),
    enabled: isSelfId || canAttendance,
  });
  const balances = useQuery({
    queryKey: ['leave', 'balances', id],
    queryFn: () => http.get<LeaveBalanceDto[]>(isSelfId ? '/leave/balances/me' : `/leave/balances/${id}`),
    enabled: isSelfId || canLeave,
  });
  const setStatus = useMutation({
    mutationFn: (status: 'ACTIVE' | 'INACTIVE') => http.patch<EmployeeDto>(`/employees/${id}/status`, { status }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['employee', id] }),
  });

  if (emp.isLoading) return <div className="muted">Loading…</div>;
  if (emp.error) return <div className="card error">{(emp.error as Error).message}</div>;
  const e = emp.data!;
  const isSelf = e.id === user!.employeeId;

  const field = (label: string, value: React.ReactNode) => (
    <div className="field"><span>{label}</span><div>{value || '—'}</div></div>
  );

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{e.fullName}</h1>
          <p className="muted">{e.employeeCode} · {e.designation?.title ?? 'No designation'} · {e.department?.name ?? 'No department'}</p>
        </div>
        <div className="row">
          {can('onboarding.manage') && <Link className="btn ghost" to={`/onboarding/${e.id}`}>Onboarding</Link>}
          {can('employees.update') && <Link className="btn" to={`/employees/${e.id}/edit`}>Edit</Link>}
          {can('employees.deactivate') && !isSelf && (
            <button
              className={`btn ${e.status === 'ACTIVE' ? 'danger' : ''}`}
              disabled={setStatus.isPending}
              onClick={() => {
                const next = e.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
                if (next === 'ACTIVE' || window.confirm(`Deactivate ${e.fullName}? They will no longer be able to sign in.`)) setStatus.mutate(next);
              }}
            >
              {e.status === 'ACTIVE' ? 'Deactivate' : 'Reactivate'}
            </button>
          )}
        </div>
      </div>
      {setStatus.error && <div className="error">{(setStatus.error as Error).message}</div>}
      <div className="grid2">
        <div className="card">
          <h3>Contact</h3>
          {field('Work email', e.workEmail)}
          {field('Phone', e.phone)}
        </div>
        <div className="card">
          <h3>Employment</h3>
          {field('Status', <span className={`pill ${e.status.toLowerCase()}`}>{e.status === 'ACTIVE' ? 'Active' : 'Inactive'}</span>)}
          {field('Date of joining', e.dateOfJoining)}
          {field('Work mode', e.workMode)}
          {field('Reports to', e.reportingManager && <Link to={`/employees/${e.reportingManager.id}`}>{e.reportingManager.fullName}</Link>)}
          {field('Roles', e.roles.map((r) => ROLE_LABELS[r]).join(', '))}
        </div>
      </div>
      {balances.data && (
        <>
          <h3>Leave balance</h3>
          <Balances balances={balances.data} />
        </>
      )}
      {attendance.data && (
        <>
          <h3>Attendance this month</h3>
          <MonthTable data={attendance.data} />
        </>
      )}
      {!!reports.data?.length && (
        <div className="card">
          <h3>Direct reports ({reports.data.length})</h3>
          <ul className="plain">
            {reports.data.map((r) => (
              <li key={r.id}><Link to={`/employees/${r.id}`}>{r.fullName}</Link> <small className="muted">{r.designation?.title}</small></li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
