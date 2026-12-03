import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { DAY_STATUS_LABELS, type AttendanceMonth, type CorrectionDto, type DepartmentDto, type RegisterRow } from '@bts/shared';
import { http } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { DayPill, StatusPill, fmtDate, fmtMinutes, monthLabel, shiftMonth, useTabs } from '../components/common';
import { TodayCard } from '../components/TodayCard';

const thisMonth = () => new Date().toISOString().slice(0, 7);
const todayIso = () => new Date().toLocaleDateString('en-CA');

export function AttendancePage() {
  const { can, user } = useAuth();
  const reviewer = can('attendance.review') || can('attendance.manage');
  const tabs = useTabs([
    { id: 'mine', label: 'My attendance', show: !!user!.employeeId },
    { id: 'register', label: 'Team register', show: reviewer },
    { id: 'corrections', label: 'Correction requests', show: reviewer },
  ]);
  return (
    <>
      <h1>Attendance</h1>
      {tabs.bar}
      {tabs.current === 'mine' && <MyAttendance />}
      {tabs.current === 'register' && <Register />}
      {tabs.current === 'corrections' && <ReviewCorrections />}
    </>
  );
}

export function MonthTable({ data }: { data: AttendanceMonth }) {
  const s = data.summary;
  return (
    <>
      <div className="stats">
        <div className="stat"><span>Attendance</span><b>{s.attendancePercent === null ? '—' : `${s.attendancePercent}%`}</b></div>
        <div className="stat"><span>Present</span><b>{s.present}</b></div>
        <div className="stat"><span>Half days</span><b>{s.halfDay}</b></div>
        <div className="stat"><span>Late</span><b>{s.late}</b></div>
        <div className="stat"><span>Absent</span><b>{s.absent}</b></div>
        <div className="stat"><span>Leave</span><b>{s.onLeave}</b></div>
      </div>
      <div className="card flush">
        <table>
          <thead><tr><th>Date</th><th>Status</th><th>In</th><th>Out</th><th>Worked</th><th>Mode</th></tr></thead>
          <tbody>
            {data.days.map((d) => (
              <tr key={d.date} className={d.status === 'WEEK_OFF' || d.status === 'HOLIDAY' ? 'dim' : ''}>
                <td>{new Date(`${d.date}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</td>
                <td><DayPill status={d.status} late={d.isLate} /> {d.holidayName && <small className="muted">{d.holidayName}</small>}{d.leaveType && <small className="muted">{d.leaveType}</small>}</td>
                <td>{d.checkIn ?? ''}</td>
                <td>{d.checkOut ?? ''}</td>
                <td>{d.workedMinutes !== null ? fmtMinutes(d.workedMinutes) : ''}</td>
                <td>{d.workMode ? (d.workMode === 'REMOTE' ? 'WFH' : d.workMode[0] + d.workMode.slice(1).toLowerCase()) : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function MyAttendance() {
  const [month, setMonth] = useState(thisMonth());
  const data = useQuery({ queryKey: ['attendance', 'me', month], queryFn: () => http.get<AttendanceMonth>(`/attendance/me?month=${month}`) });
  return (
    <>
      <TodayCard />
      <div className="grid2">
        <CorrectionForm />
        <MyCorrections />
      </div>
      <div className="page-head">
        <h3>{monthLabel(month)}</h3>
        <div className="row">
          <button className="btn ghost small" onClick={() => setMonth(shiftMonth(month, -1))}>Previous</button>
          <button className="btn ghost small" disabled={month >= thisMonth()} onClick={() => setMonth(shiftMonth(month, 1))}>Next</button>
        </div>
      </div>
      {data.data && <MonthTable data={data.data} />}
    </>
  );
}

function CorrectionForm() {
  const qc = useQueryClient();
  const [date, setDate] = useState('');
  const [inT, setIn] = useState('');
  const [outT, setOut] = useState('');
  const [reason, setReason] = useState('');
  const [done, setDone] = useState(false);
  const submit = useMutation({
    mutationFn: () => http.post('/attendance/corrections', { date, requestedCheckIn: inT || null, requestedCheckOut: outT || null, reason }),
    onSuccess: () => { setDone(true); setDate(''); setIn(''); setOut(''); setReason(''); qc.invalidateQueries({ queryKey: ['corrections'] }); },
  });
  return (
    <form className="card" onSubmit={(e: FormEvent) => { e.preventDefault(); setDone(false); submit.mutate(); }}>
      <h3>Request a correction</h3>
      <p className="muted small">Missed a check-in or check-out? Your manager reviews the request.</p>
      <div className="form-grid tight">
        <label>Date<input type="date" value={date} max={todayIso()} onChange={(e) => setDate(e.target.value)} required /></label>
        <label>Check in<input type="time" value={inT} onChange={(e) => setIn(e.target.value)} /></label>
        <label>Check out<input type="time" value={outT} onChange={(e) => setOut(e.target.value)} /></label>
      </div>
      <label>Reason<input value={reason} onChange={(e) => setReason(e.target.value)} required minLength={5} placeholder="e.g. Forgot to check out" /></label>
      {submit.error && <div className="error">{(submit.error as Error).message}</div>}
      {done && <div className="success">Sent for review.</div>}
      <button className="btn" disabled={submit.isPending}>Send request</button>
    </form>
  );
}

function MyCorrections() {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ['corrections', 'mine'], queryFn: () => http.get<CorrectionDto[]>('/attendance/corrections?view=mine') });
  const cancel = useMutation({ mutationFn: (id: string) => http.post(`/attendance/corrections/${id}/cancel`), onSuccess: () => qc.invalidateQueries({ queryKey: ['corrections'] }) });
  return (
    <div className="card">
      <h3>My correction requests</h3>
      {!list.data?.length && <p className="muted">None yet.</p>}
      <ul className="plain">
        {list.data?.slice(0, 8).map((c) => (
          <li key={c.id} className="row between">
            <span>{fmtDate(c.date)} · {[c.requestedCheckIn && `in ${c.requestedCheckIn}`, c.requestedCheckOut && `out ${c.requestedCheckOut}`].filter(Boolean).join(', ')}</span>
            <span className="row tight">
              <StatusPill status={c.status} />
              {c.status === 'PENDING' && <button className="btn ghost small" onClick={() => cancel.mutate(c.id)}>Cancel</button>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Register() {
  const [date, setDate] = useState(todayIso());
  const [dept, setDept] = useState('');
  const depts = useQuery({ queryKey: ['departments'], queryFn: () => http.get<DepartmentDto[]>('/departments') });
  const rows = useQuery({
    queryKey: ['attendance', 'register', date, dept],
    queryFn: () => http.get<RegisterRow[]>(`/attendance/register?date=${date}${dept ? `&departmentId=${dept}` : ''}`),
  });
  const counts = new Map<string, number>();
  rows.data?.forEach((r) => counts.set(r.day.status, (counts.get(r.day.status) ?? 0) + 1));
  const late = rows.data?.filter((r) => r.day.isLate).length ?? 0;

  return (
    <>
      <div className="filters">
        <input type="date" value={date} max={todayIso()} onChange={(e) => setDate(e.target.value)} />
        <select value={dept} onChange={(e) => setDept(e.target.value)}>
          <option value="">All departments</option>
          {depts.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
      </div>
      <div className="row wrap summary-chips">
        {[...counts.entries()].map(([s, n]) => <span key={s} className="chip">{DAY_STATUS_LABELS[s as keyof typeof DAY_STATUS_LABELS] || s}: <b>{n}</b></span>)}
        {late > 0 && <span className="chip">Late: <b>{late}</b></span>}
      </div>
      <div className="card flush">
        <table>
          <thead><tr><th>Employee</th><th>Department</th><th>Status</th><th>In</th><th>Out</th><th>Worked</th></tr></thead>
          <tbody>
            {rows.isLoading && <tr><td colSpan={6} className="muted">Loading…</td></tr>}
            {rows.data?.map((r) => (
              <tr key={r.employee.id}>
                <td><Link to={`/employees/${r.employee.id}?tab=attendance`}>{r.employee.fullName}</Link> <small className="muted">{r.employee.employeeCode}</small></td>
                <td>{r.employee.department ?? '—'}</td>
                <td><DayPill status={r.day.status} late={r.day.isLate} /></td>
                <td>{r.day.checkIn ?? ''}</td>
                <td>{r.day.checkOut ?? ''}</td>
                <td>{r.day.workedMinutes !== null ? fmtMinutes(r.day.workedMinutes) : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function ReviewCorrections() {
  const qc = useQueryClient();
  const [status, setStatus] = useState('PENDING');
  const list = useQuery({
    queryKey: ['corrections', 'review', status],
    queryFn: () => http.get<CorrectionDto[]>(`/attendance/corrections?view=review${status ? `&status=${status}` : ''}`),
  });
  const decide = useMutation({
    mutationFn: (p: { id: string; decision: 'APPROVE' | 'REJECT'; note?: string }) =>
      http.patch(`/attendance/corrections/${p.id}/decision`, { decision: p.decision, note: p.note }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['corrections'] }),
  });
  return (
    <>
      <div className="filters">
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="PENDING">Pending</option>
          <option value="APPROVED">Approved</option>
          <option value="REJECTED">Rejected</option>
          <option value="">All</option>
        </select>
      </div>
      {decide.error && <div className="error">{(decide.error as Error).message}</div>}
      <div className="card flush">
        <table>
          <thead><tr><th>Employee</th><th>Date</th><th>Requested</th><th>Reason</th><th>Status</th><th /></tr></thead>
          <tbody>
            {!list.data?.length && <tr><td colSpan={6} className="muted">No requests.</td></tr>}
            {list.data?.map((c) => (
              <tr key={c.id}>
                <td>{c.employee.fullName} <small className="muted">{c.employee.employeeCode}</small></td>
                <td>{fmtDate(c.date)}</td>
                <td>{[c.requestedCheckIn && `In ${c.requestedCheckIn}`, c.requestedCheckOut && `Out ${c.requestedCheckOut}`].filter(Boolean).join(' · ')}</td>
                <td>{c.reason}{c.reviewNote && <><br /><small className="muted">Note: {c.reviewNote}</small></>}</td>
                <td><StatusPill status={c.status} /></td>
                <td>
                  {c.status === 'PENDING' && (
                    <div className="row tight">
                      <button className="btn small" onClick={() => decide.mutate({ id: c.id, decision: 'APPROVE' })}>Approve</button>
                      <button className="btn ghost small" onClick={() => {
                        const note = window.prompt('Reason for rejecting (shown to the employee)') ?? undefined;
                        decide.mutate({ id: c.id, decision: 'REJECT', note });
                      }}>Reject</button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
