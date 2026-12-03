import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import type { HolidayDto, LeaveBalanceDto, LeaveRequestDto, LeaveTypeDto } from '@bts/shared';
import { http } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { StatusPill, fmtDate, fmtRange, monthLabel, shiftMonth, useTabs } from '../components/common';

const year = () => new Date().getFullYear();
const thisMonth = () => new Date().toISOString().slice(0, 7);

export function LeavePage() {
  const { can, user } = useAuth();
  const approver = can('leave.approve') || can('leave.manage');
  const tabs = useTabs([
    { id: 'mine', label: 'My leave', show: !!user!.employeeId },
    { id: 'approvals', label: 'Approvals', show: approver },
    { id: 'calendar', label: user!.scope === 'SELF' ? 'Holidays' : 'Team calendar' },
    { id: 'setup', label: 'Leave types & holidays', show: can('leave.manage') },
  ]);
  return (
    <>
      <h1>Leave</h1>
      {tabs.bar}
      {tabs.current === 'mine' && <MyLeave />}
      {tabs.current === 'approvals' && <Approvals />}
      {tabs.current === 'calendar' && <TeamCalendar />}
      {tabs.current === 'setup' && <Setup />}
    </>
  );
}

export function Balances({ balances }: { balances?: LeaveBalanceDto[] }) {
  return (
    <div className="stats">
      {balances?.map((b) => (
        <div className="stat" key={b.leaveType.id}>
          <span>{b.leaveType.name}</span>
          <b>{b.available === null ? '∞' : b.available}</b>
          <small className="muted">
            {b.leaveType.unlimited ? `${b.used} used` : `of ${b.allocated + b.carriedIn + b.adjustment} · ${b.used} used${b.pending ? ` · ${b.pending} pending` : ''}`}
          </small>
        </div>
      ))}
    </div>
  );
}

function MyLeave() {
  const qc = useQueryClient();
  const balances = useQuery({ queryKey: ['leave', 'balances', 'me'], queryFn: () => http.get<LeaveBalanceDto[]>('/leave/balances/me') });
  const mine = useQuery({ queryKey: ['leave', 'requests', 'mine'], queryFn: () => http.get<LeaveRequestDto[]>('/leave/requests?view=mine') });
  const cancel = useMutation({
    mutationFn: (id: string) => http.post(`/leave/requests/${id}/cancel`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['leave'] }),
  });
  const today = new Date().toLocaleDateString('en-CA');
  return (
    <>
      <Balances balances={balances.data} />
      <div className="grid2">
        <ApplyForm balances={balances.data} />
        <div className="card">
          <h3>My requests</h3>
          {cancel.error && <div className="error">{(cancel.error as Error).message}</div>}
          {!mine.data?.length && <p className="muted">No leave requests yet.</p>}
          <ul className="plain">
            {mine.data?.map((r) => (
              <li key={r.id} className="request">
                <div className="row between">
                  <strong>{r.leaveType.name} · {r.days} day{r.days === 1 ? '' : 's'}</strong>
                  <StatusPill status={r.status} />
                </div>
                <div className="muted small">{fmtRange(r.startDate, r.endDate, r.halfDay)} · {r.approver ? `Approver: ${r.approver.fullName}` : 'Approver: HR'}</div>
                {r.decisionNote && <div className="small">Note: {r.decisionNote}</div>}
                {(r.status === 'PENDING' || (r.status === 'APPROVED' && r.startDate > today)) && (
                  <button className="btn ghost small" onClick={() => window.confirm('Cancel this leave request?') && cancel.mutate(r.id)}>Cancel</button>
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </>
  );
}

function ApplyForm({ balances }: { balances?: LeaveBalanceDto[] }) {
  const qc = useQueryClient();
  const types = useQuery({ queryKey: ['leave', 'types'], queryFn: () => http.get<LeaveTypeDto[]>('/leave/types') });
  const [typeId, setTypeId] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [halfDay, setHalfDay] = useState(false);
  const [reason, setReason] = useState('');
  const [done, setDone] = useState<LeaveRequestDto | null>(null);
  const type = types.data?.find((t) => t.id === typeId);
  const bal = balances?.find((b) => b.leaveType.id === typeId);

  const apply = useMutation({
    mutationFn: () => http.post<LeaveRequestDto>('/leave/requests', { leaveTypeId: typeId, startDate: start, endDate: end || start, halfDay, reason }),
    onSuccess: (r) => { setDone(r); setStart(''); setEnd(''); setHalfDay(false); setReason(''); qc.invalidateQueries({ queryKey: ['leave'] }); },
  });

  return (
    <form className="card" onSubmit={(e: FormEvent) => { e.preventDefault(); setDone(null); apply.mutate(); }}>
      <h3>Apply for leave</h3>
      <label>Leave type
        <select value={typeId} onChange={(e) => setTypeId(e.target.value)} required>
          <option value="">Choose…</option>
          {types.data?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </label>
      {bal && <small className="muted">{bal.available === null ? 'No limit (unpaid)' : `${bal.available} day(s) available`}</small>}
      <div className="form-grid tight">
        <label>From<input type="date" value={start} onChange={(e) => { setStart(e.target.value); if (!end || end < e.target.value) setEnd(e.target.value); }} required /></label>
        <label>To<input type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} disabled={halfDay} required /></label>
      </div>
      {type?.allowHalfDay && (start === end || !end) && (
        <label className="check"><input type="checkbox" checked={halfDay} onChange={(e) => setHalfDay(e.target.checked)} /> Half day</label>
      )}
      <label>Reason<textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} required minLength={3} /></label>
      <small className="muted">Weekends and company holidays are not counted.</small>
      {apply.error && <div className="error">{(apply.error as Error).message}</div>}
      {done && <div className="success">Sent to {done.approver?.fullName ?? 'HR'} for approval ({done.days} day{done.days === 1 ? '' : 's'}).</div>}
      <button className="btn" disabled={apply.isPending}>Submit</button>
    </form>
  );
}

function Approvals() {
  const qc = useQueryClient();
  const [status, setStatus] = useState('PENDING');
  const list = useQuery({
    queryKey: ['leave', 'requests', 'approvals', status],
    queryFn: () => http.get<LeaveRequestDto[]>(`/leave/requests?view=approvals${status ? `&status=${status}` : ''}`),
  });
  const decide = useMutation({
    mutationFn: (p: { id: string; decision: 'APPROVE' | 'REJECT'; note?: string }) => http.patch(`/leave/requests/${p.id}/decision`, { decision: p.decision, note: p.note }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['leave'] }),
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
          <thead><tr><th>Employee</th><th>Leave</th><th>Dates</th><th className="num">Days</th><th>Reason</th><th>Status</th><th /></tr></thead>
          <tbody>
            {!list.data?.length && <tr><td colSpan={7} className="muted">Nothing to show.</td></tr>}
            {list.data?.map((r) => (
              <tr key={r.id}>
                <td>{r.employee.fullName} <small className="muted">{r.employee.employeeCode}</small></td>
                <td>{r.leaveType.name}</td>
                <td>{fmtRange(r.startDate, r.endDate, r.halfDay)}</td>
                <td className="num">{r.days}</td>
                <td>{r.reason}{r.decisionNote && <><br /><small className="muted">Note: {r.decisionNote}</small></>}</td>
                <td><StatusPill status={r.status} /><br /><small className="muted">Applied {fmtDate(r.createdAt.slice(0, 10))}</small></td>
                <td>
                  {r.status === 'PENDING' && (
                    <div className="row tight">
                      <button className="btn small" disabled={decide.isPending} onClick={() => decide.mutate({ id: r.id, decision: 'APPROVE' })}>Approve</button>
                      <button className="btn ghost small" disabled={decide.isPending} onClick={() => {
                        const note = window.prompt('Reason for rejecting (shown to the employee)');
                        if (note !== null) decide.mutate({ id: r.id, decision: 'REJECT', note });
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

function TeamCalendar() {
  const { user } = useAuth();
  const [month, setMonth] = useState(thisMonth());
  const leave = useQuery({ queryKey: ['leave', 'calendar', month], queryFn: () => http.get<LeaveRequestDto[]>(`/leave/calendar?month=${month}`), enabled: user!.scope !== 'SELF' });
  const hols = useQuery({ queryKey: ['holidays', month.slice(0, 4)], queryFn: () => http.get<HolidayDto[]>(`/holidays?year=${month.slice(0, 4)}`) });
  const monthHols = hols.data?.filter((h) => h.date.startsWith(month)) ?? [];
  return (
    <>
      <div className="page-head">
        <h3>{monthLabel(month)}</h3>
        <div className="row">
          <button className="btn ghost small" onClick={() => setMonth(shiftMonth(month, -1))}>Previous</button>
          <button className="btn ghost small" onClick={() => setMonth(shiftMonth(month, 1))}>Next</button>
        </div>
      </div>
      <div className="grid2">
        {user!.scope !== 'SELF' && (
          <div className="card">
            <h3>Who is away</h3>
            {!leave.data?.length && <p className="muted">No leave this month.</p>}
            <ul className="plain">
              {leave.data?.map((r) => (
                <li key={r.id} className="row between">
                  <span><strong>{r.employee.fullName}</strong> <span className="muted small">{r.leaveType.code}</span></span>
                  <span className="row tight"><span className="small">{fmtRange(r.startDate, r.endDate, r.halfDay)}</span><StatusPill status={r.status} /></span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="card">
          <h3>Holidays in {monthLabel(month)}</h3>
          {!monthHols.length && <p className="muted">No company holidays this month.</p>}
          <ul className="plain">{monthHols.map((h) => <li key={h.id}>{fmtDate(h.date)} · {h.name}{h.optional && <span className="muted"> (optional)</span>}</li>)}</ul>
        </div>
      </div>
    </>
  );
}

function Setup() {
  const qc = useQueryClient();
  const [y, setY] = useState(year());
  const types = useQuery({ queryKey: ['leave', 'types', 'all'], queryFn: () => http.get<LeaveTypeDto[]>('/leave/types?all=true') });
  const hols = useQuery({ queryKey: ['holidays', String(y)], queryFn: () => http.get<HolidayDto[]>(`/holidays?year=${y}`) });
  const [hDate, setHDate] = useState('');
  const [hName, setHName] = useState('');
  const refresh = () => { qc.invalidateQueries({ queryKey: ['leave'] }); qc.invalidateQueries({ queryKey: ['holidays'] }); };
  const addHol = useMutation({ mutationFn: () => http.post('/holidays', { date: hDate, name: hName }), onSuccess: () => { setHDate(''); setHName(''); refresh(); } });
  const delHol = useMutation({ mutationFn: (id: string) => http.del(`/holidays/${id}`), onSuccess: refresh });
  const updType = useMutation({ mutationFn: (p: { id: string; body: Partial<LeaveTypeDto> }) => http.patch(`/leave/types/${p.id}`, p.body), onSuccess: refresh });
  const err = addHol.error || delHol.error || updType.error;

  return (
    <div className="grid2">
      <div className="card">
        <h3>Leave types</h3>
        <p className="muted small">Quota changes apply to balances created from now on; existing balances can be adjusted per employee.</p>
        <table>
          <thead><tr><th>Type</th><th className="num">Days/year</th><th className="num">Carry fwd</th><th>Half day</th><th>Active</th></tr></thead>
          <tbody>
            {types.data?.map((t) => (
              <tr key={t.id}>
                <td><strong>{t.code}</strong> {t.name}{!t.isPaid && <small className="muted"> (unpaid)</small>}</td>
                <td className="num">
                  {t.annualQuota === null ? '∞' : (
                    <input type="number" className="num-input" defaultValue={t.annualQuota} min={0} step={0.5}
                      onBlur={(e) => Number(e.target.value) !== t.annualQuota && updType.mutate({ id: t.id, body: { annualQuota: Number(e.target.value) } })} />
                  )}
                </td>
                <td className="num">
                  <input type="number" className="num-input" defaultValue={t.carryForward} min={0} step={0.5}
                    onBlur={(e) => Number(e.target.value) !== t.carryForward && updType.mutate({ id: t.id, body: { carryForward: Number(e.target.value) } })} />
                </td>
                <td><input type="checkbox" checked={t.allowHalfDay} onChange={(e) => updType.mutate({ id: t.id, body: { allowHalfDay: e.target.checked } })} /></td>
                <td><input type="checkbox" checked={t.isActive} onChange={(e) => updType.mutate({ id: t.id, body: { isActive: e.target.checked } })} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="card">
        <div className="row between">
          <h3>Holidays</h3>
          <select value={y} onChange={(e) => setY(Number(e.target.value))}>
            {[year() - 1, year(), year() + 1].map((v) => <option key={v}>{v}</option>)}
          </select>
        </div>
        <ul className="plain">
          {hols.data?.map((h) => (
            <li key={h.id} className="row between">
              <span>{fmtDate(h.date)} · {h.name}</span>
              <button className="btn ghost small" onClick={() => window.confirm(`Remove ${h.name}?`) && delHol.mutate(h.id)}>Remove</button>
            </li>
          ))}
        </ul>
        <form className="row inline-form wrap" onSubmit={(e: FormEvent) => { e.preventDefault(); addHol.mutate(); }}>
          <input type="date" value={hDate} onChange={(e) => setHDate(e.target.value)} required />
          <input placeholder="Holiday name" value={hName} onChange={(e) => setHName(e.target.value)} required />
          <button className="btn">Add</button>
        </form>
      </div>
      {err && <div className="error">{(err as Error).message}</div>}
    </div>
  );
}
