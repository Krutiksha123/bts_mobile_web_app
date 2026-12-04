import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  KPI_DIRECTION_LABELS,
  KPI_DIRECTIONS,
  KPI_PERIOD_LABELS,
  KPI_PERIODS,
  REVIEW_STATUS_LABELS,
  weightedKpiScore,
  type KpiDetailDto,
  type KpiDirection,
  type KpiDto,
  type KpiEmployeeSummary,
  type KpiPeriod,
  type KpiTemplateDto,
  type ReviewDto,
} from '@bts/shared';
import { http } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { fmtDate, useTabs } from '../components/common';
import { Progress, localToday, useTeam } from '../components/work';

/** The calendar quarter containing a date, e.g. { label: '2026 Q4', start: '2026-10-01', end: '2026-12-31' }. */
export function quarterOf(date = localToday()) {
  const [y, m] = date.split('-').map(Number);
  const q = Math.floor((m - 1) / 3);
  const start = `${y}-${String(q * 3 + 1).padStart(2, '0')}-01`;
  const end = new Date(Date.UTC(y, q * 3 + 3, 0)).toISOString().slice(0, 10);
  return { label: `${y} Q${q + 1}`, start, end };
}

const fmtNum = (n: number | null, unit?: string | null) => (n === null ? '—' : `${n.toLocaleString()}${unit ? ` ${unit}` : ''}`);

export function KpiPage() {
  const { can, user } = useAuth();
  const manager = can('kpi.manage') || user!.scope !== 'SELF';
  const tabs = useTabs([
    { id: 'mine', label: 'My KPIs', show: !!user!.employeeId },
    { id: 'team', label: 'Team KPIs', show: manager },
    { id: 'reviews', label: 'Performance reviews' },
    { id: 'templates', label: 'KPI templates', show: can('kpi.manage') },
  ]);
  return (
    <>
      <h1>KPI & Performance</h1>
      {tabs.bar}
      {tabs.current === 'mine' && <MyKpis />}
      {tabs.current === 'team' && <TeamKpis />}
      {tabs.current === 'reviews' && <Reviews />}
      {tabs.current === 'templates' && <Templates />}
    </>
  );
}

export function KpiTable({ kpis, showOwner, empty }: { kpis?: KpiDto[]; showOwner?: boolean; empty: string }) {
  if (!kpis) return <p className="muted pad">Loading…</p>;
  if (!kpis.length) return <p className="muted pad">{empty}</p>;
  return (
    <table>
      <thead>
        <tr>{showOwner && <th>Employee</th>}<th>KPI</th><th>Period</th><th className="num">Target</th><th className="num">Achieved</th><th>Progress</th><th className="num">Weight</th><th>Last update</th></tr>
      </thead>
      <tbody>
        {kpis.map((k) => (
          <tr key={k.id} className={k.status === 'CLOSED' ? 'dim' : ''}>
            {showOwner && <td>{k.employee.fullName}</td>}
            <td>
              <Link to={`/kpi/${k.id}`}>{k.title}</Link>
              <div className="small muted">{k.direction === 'LOWER_IS_BETTER' ? 'Lower is better' : ''}{k.status === 'CLOSED' ? ' Closed' : ''}</div>
            </td>
            <td className="small">{fmtDate(k.periodStart)} – {fmtDate(k.periodEnd)}</td>
            <td className="num">{fmtNum(k.target, k.unit)}</td>
            <td className="num">{fmtNum(k.actual, k.unit)}</td>
            <td style={{ minWidth: 130 }}><Progress value={k.percent === null ? null : Math.min(100, k.percent)} label={k.percent === null ? 'No data' : `${k.percent}%`} /></td>
            <td className="num">{k.weightage}%</td>
            <td className="small">{k.lastUpdateAt ? new Date(k.lastUpdateAt).toLocaleDateString() : <span className="muted">None</span>}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function MyKpis() {
  const q = quarterOf();
  const list = useQuery({ queryKey: ['kpis', 'mine'], queryFn: () => http.get<KpiDto[]>('/kpis?view=mine') });
  const current = list.data?.filter((k) => k.periodEnd >= localToday() && k.periodStart <= localToday() && k.status === 'ACTIVE');
  const score = current ? weightedKpiScore(current) : null;
  return (
    <>
      <div className="stats">
        <div className="stat"><span>Current KPIs</span><b>{current?.length ?? '—'}</b></div>
        <div className="stat"><span>Weighted score</span><b>{score === null ? '—' : `${score}%`}</b><small className="muted">each KPI capped at 100%</small></div>
        <div className="stat"><span>This quarter</span><b style={{ fontSize: 20 }}>{q.label}</b></div>
      </div>
      <p className="muted small">Open a KPI to record your latest measured value. Your manager sees when you update it.</p>
      <div className="card flush"><KpiTable kpis={list.data} empty="No KPIs assigned to you yet." /></div>
    </>
  );
}

function TeamKpis() {
  const { can } = useAuth();
  const q = quarterOf();
  const [from, setFrom] = useState(q.start);
  const [to, setTo] = useState(q.end);
  const [assigning, setAssigning] = useState(false);
  const [employeeId, setEmployeeId] = useState('');
  const summary = useQuery({ queryKey: ['kpis', 'summary', from, to], queryFn: () => http.get<KpiEmployeeSummary[]>(`/kpis/summary?from=${from}&to=${to}`), enabled: !!from && !!to && to >= from });
  const list = useQuery({
    queryKey: ['kpis', 'team', from, to, employeeId],
    queryFn: () => http.get<KpiDto[]>(`/kpis?view=team&from=${from}&to=${to}${employeeId ? `&employeeId=${employeeId}` : ''}`),
    enabled: !!from && !!to && to >= from,
  });
  return (
    <>
      <div className="filters">
        <label className="check">From <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="check">To <input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        {can('kpi.manage') && !assigning && <button className="btn" onClick={() => setAssigning(true)}>Assign KPI</button>}
      </div>
      {assigning && <AssignForm onDone={() => setAssigning(false)} />}
      <div className="card flush">
        <h3 className="pad" style={{ margin: 0 }}>Scores for the period</h3>
        {summary.data && !summary.data.length && <p className="muted pad">No KPIs in this period.</p>}
        {!!summary.data?.length && (
          <table className="clickable">
            <thead><tr><th>Employee</th><th className="num">KPIs</th><th className="num">With data</th><th>Weighted score</th></tr></thead>
            <tbody>
              {summary.data.map((s) => (
                <tr key={s.employee.id} onClick={() => setEmployeeId(employeeId === s.employee.id ? '' : s.employee.id)} className={employeeId === s.employee.id ? 'selected' : ''}>
                  <td>{s.employee.fullName} <span className="muted small">{s.employee.employeeCode}</span></td>
                  <td className="num">{s.kpiCount}</td>
                  <td className="num">{s.withProgress}</td>
                  <td style={{ minWidth: 160 }}><Progress value={s.score} label={s.score === null ? 'No data' : `${s.score}%`} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <div className="page-head"><h3>{employeeId ? 'KPIs for the selected person' : 'All team KPIs'}</h3>{employeeId && <button className="link" onClick={() => setEmployeeId('')}>Show everyone</button>}</div>
      <div className="card flush"><KpiTable kpis={list.data} showOwner empty="No KPIs in this period." /></div>
    </>
  );
}

function AssignForm({ onDone }: { onDone: () => void }) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const team = useTeam();
  const templates = useQuery({ queryKey: ['kpi-templates'], queryFn: () => http.get<KpiTemplateDto[]>('/kpi-templates') });
  const q = quarterOf();
  const [templateId, setTemplateId] = useState('');
  const [title, setTitle] = useState('');
  const [unit, setUnit] = useState('');
  const [target, setTarget] = useState('');
  const [weightage, setWeightage] = useState('0');
  const [direction, setDirection] = useState<KpiDirection>('HIGHER_IS_BETTER');
  const [measurement, setMeasurement] = useState('');
  const [periodStart, setStart] = useState(q.start);
  const [periodEnd, setEnd] = useState(q.end);
  const [people, setPeople] = useState<string[]>([]);
  const pick = (id: string) => {
    setTemplateId(id);
    const t = templates.data?.find((x) => x.id === id);
    if (!t) return;
    setTitle(t.title); setUnit(t.unit ?? ''); setTarget(t.defaultTarget?.toString() ?? ''); setWeightage(String(t.weightage));
    setDirection(t.direction); setMeasurement(t.measurement ?? '');
  };
  const save = useMutation({
    mutationFn: () => http.post<KpiDto[]>('/kpis', {
      templateId: templateId || undefined, employeeIds: people, title, unit: unit || null, target: Number(target), weightage: Number(weightage),
      direction, measurement: measurement || null, periodStart, periodEnd,
    }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['kpis'] }); onDone(); },
  });
  const members = (team.data ?? []).filter((e) => e.id !== user!.employeeId);
  return (
    <form className="card" onSubmit={(e: FormEvent) => { e.preventDefault(); save.mutate(); }}>
      <h3>Assign a KPI</h3>
      <div className="form-grid">
        <label>Template (optional)
          <select value={templateId} onChange={(e) => pick(e.target.value)}>
            <option value="">No template</option>
            {templates.data?.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
          </select>
        </label>
        <label>KPI title<input value={title} onChange={(e) => setTitle(e.target.value)} required minLength={2} /></label>
        <label>Target<input type="number" min={0} step="any" value={target} onChange={(e) => setTarget(e.target.value)} required /></label>
        <label>Unit<input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="%, sites, hours…" /></label>
        <label>Weightage %<input type="number" min={0} max={100} value={weightage} onChange={(e) => setWeightage(e.target.value)} /></label>
        <label>Scoring
          <select value={direction} onChange={(e) => setDirection(e.target.value as KpiDirection)}>
            {KPI_DIRECTIONS.map((d) => <option key={d} value={d}>{KPI_DIRECTION_LABELS[d]}</option>)}
          </select>
        </label>
        <label>Period start<input type="date" value={periodStart} onChange={(e) => setStart(e.target.value)} required /></label>
        <label>Period end<input type="date" value={periodEnd} min={periodStart} onChange={(e) => setEnd(e.target.value)} required /></label>
      </div>
      <label>How it's measured<input value={measurement} onChange={(e) => setMeasurement(e.target.value)} /></label>
      <fieldset>
        <legend>Assign to ({people.length} selected). Each person gets their own KPI.</legend>
        <div className="row wrap">
          {members.map((m) => (
            <label key={m.id} className="check small">
              <input type="checkbox" checked={people.includes(m.id)} onChange={(e) => setPeople(e.target.checked ? [...people, m.id] : people.filter((p) => p !== m.id))} /> {m.fullName}
            </label>
          ))}
        </div>
      </fieldset>
      {save.error && <div className="error">{(save.error as Error).message}</div>}
      <div className="row">
        <button className="btn" disabled={save.isPending || !people.length}>Assign</button>
        <button type="button" className="btn ghost" onClick={onDone}>Cancel</button>
      </div>
    </form>
  );
}

export function KpiDetailPage() {
  const { id } = useParams();
  const qc = useQueryClient();
  const nav = useNavigate();
  const kpi = useQuery({ queryKey: ['kpis', 'detail', id], queryFn: () => http.get<KpiDetailDto>(`/kpis/${id}`) });
  const [value, setValue] = useState('');
  const [note, setNote] = useState('');
  const [link, setLink] = useState('');
  const set = (k: KpiDetailDto) => { qc.setQueryData(['kpis', 'detail', id], k); qc.invalidateQueries({ queryKey: ['kpis'] }); };
  const record = useMutation({
    mutationFn: () => http.post<KpiDetailDto>(`/kpis/${id}/progress`, { value: Number(value), note: note || null, evidenceLink: link || null }),
    onSuccess: (k) => { setValue(''); setNote(''); setLink(''); set(k); },
  });
  const [target, setTarget] = useState('');
  const edit = useMutation({ mutationFn: (body: object) => http.patch<KpiDetailDto>(`/kpis/${id}`, body), onSuccess: set });
  const remove = useMutation({ mutationFn: () => http.del(`/kpis/${id}`), onSuccess: () => { qc.invalidateQueries({ queryKey: ['kpis'] }); nav('/kpi?tab=team'); } });

  if (kpi.isLoading) return <p className="muted">Loading…</p>;
  if (kpi.error || !kpi.data) return <div className="error">{(kpi.error as Error)?.message ?? 'KPI not found'}</div>;
  const k = kpi.data;
  const err = (record.error || edit.error || remove.error) as Error | null;

  return (
    <>
      <p><Link to="/kpi">← KPI & Performance</Link></p>
      <h1>{k.title}</h1>
      <p className="muted">{k.employee.fullName} · {fmtDate(k.periodStart)} – {fmtDate(k.periodEnd)}{k.assignedBy ? ` · set by ${k.assignedBy.fullName}` : ''}{k.status === 'CLOSED' ? ' · Closed' : ''}</p>
      <div className="stats">
        <div className="stat"><span>Target</span><b>{fmtNum(k.target, k.unit)}</b><small className="muted">{KPI_DIRECTION_LABELS[k.direction]}</small></div>
        <div className="stat"><span>Achieved (latest)</span><b>{fmtNum(k.actual, k.unit)}</b></div>
        <div className="stat"><span>Progress</span><b>{k.percent === null ? '—' : `${k.percent}%`}</b></div>
        <div className="stat"><span>Weightage</span><b>{k.weightage}%</b></div>
      </div>
      {(k.description || k.measurement) && (
        <div className="card">
          {k.description && <p className="prewrap">{k.description}</p>}
          {k.measurement && <p className="small"><b>How it's measured:</b> {k.measurement}</p>}
        </div>
      )}
      <div className="grid2">
        {k.canUpdate && (
          <form className="card" onSubmit={(e: FormEvent) => { e.preventDefault(); record.mutate(); }}>
            <h3>Record progress</h3>
            <p className="small muted">Enter the current total{k.unit ? ` in ${k.unit}` : ''}, not the change since last time.</p>
            <label>Value<input type="number" min={0} step="any" value={value} onChange={(e) => setValue(e.target.value)} required /></label>
            <label>Note<input value={note} onChange={(e) => setNote(e.target.value)} /></label>
            <label>Evidence link<input type="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://" /></label>
            <button className="btn" disabled={record.isPending}>Save</button>
          </form>
        )}
        {k.canManage && (
          <div className="card">
            <h3>Manage</h3>
            <form className="row wrap" onSubmit={(e: FormEvent) => { e.preventDefault(); edit.mutate({ target: Number(target) }); setTarget(''); }}>
              <input type="number" min={0} step="any" placeholder={`New target (now ${k.target})`} value={target} onChange={(e) => setTarget(e.target.value)} required />
              <button className="btn small">Change target</button>
            </form>
            <div className="row wrap" style={{ marginTop: 12 }}>
              <button className="btn ghost small" onClick={() => edit.mutate({ status: k.status === 'ACTIVE' ? 'CLOSED' : 'ACTIVE' })}>{k.status === 'ACTIVE' ? 'Close KPI' : 'Reopen KPI'}</button>
              <button className="btn ghost small" onClick={() => window.confirm('Delete this KPI and its history?') && remove.mutate()}>Delete</button>
            </div>
          </div>
        )}
      </div>
      {err && <div className="error">{err.message}</div>}
      <div className="card">
        <h3>History</h3>
        {!k.updates.length && <p className="muted">No progress recorded yet.</p>}
        <ul className="plain">
          {k.updates.map((u) => (
            <li key={u.id} className="request">
              <div className="row between" style={{ width: '100%' }}>
                <strong>{fmtNum(u.value, k.unit)}</strong>
                <span className={`pill ${u.byManager ? 'info' : 'muted'}`}>{u.byManager ? 'Recorded by manager' : 'Self-reported'}</span>
              </div>
              <div className="small muted">{fmtDate(u.date)} · {u.recordedBy ?? '—'}</div>
              {u.note && <div className="small">{u.note}</div>}
              {u.evidenceLink && <a className="small" href={u.evidenceLink} target="_blank" rel="noreferrer noopener">Evidence</a>}
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

function Templates() {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ['kpi-templates', 'all'], queryFn: () => http.get<KpiTemplateDto[]>('/kpi-templates?all=true') });
  const [title, setTitle] = useState('');
  const [unit, setUnit] = useState('');
  const [target, setTarget] = useState('');
  const [weightage, setWeightage] = useState('0');
  const [period, setPeriod] = useState<KpiPeriod>('QUARTERLY');
  const [direction, setDirection] = useState<KpiDirection>('HIGHER_IS_BETTER');
  const [measurement, setMeasurement] = useState('');
  const add = useMutation({
    mutationFn: () => http.post('/kpi-templates', { title, unit: unit || null, defaultTarget: target === '' ? null : Number(target), weightage: Number(weightage), period, direction, measurement: measurement || null }),
    onSuccess: () => { setTitle(''); setUnit(''); setTarget(''); setWeightage('0'); setMeasurement(''); qc.invalidateQueries({ queryKey: ['kpi-templates'] }); },
  });
  const toggle = useMutation({
    mutationFn: (t: KpiTemplateDto) => http.patch(`/kpi-templates/${t.id}`, { isActive: !t.isActive }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['kpi-templates'] }),
  });
  return (
    <>
      <div className="card flush">
        <table>
          <thead><tr><th>Template</th><th>Period</th><th className="num">Default target</th><th className="num">Weight</th><th className="num">In use</th><th /></tr></thead>
          <tbody>
            {list.data?.map((t) => (
              <tr key={t.id} className={t.isActive ? '' : 'dim'}>
                <td>{t.title}<div className="small muted">{KPI_DIRECTION_LABELS[t.direction]}{t.measurement ? ` · ${t.measurement}` : ''}</div></td>
                <td>{KPI_PERIOD_LABELS[t.period]}</td>
                <td className="num">{fmtNum(t.defaultTarget, t.unit)}</td>
                <td className="num">{t.weightage}%</td>
                <td className="num">{t.inUse}</td>
                <td><button className="btn ghost small" onClick={() => toggle.mutate(t)}>{t.isActive ? 'Retire' : 'Restore'}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <form className="card" onSubmit={(e: FormEvent) => { e.preventDefault(); add.mutate(); }}>
        <h3>New template</h3>
        <div className="form-grid">
          <label>Title<input value={title} onChange={(e) => setTitle(e.target.value)} required minLength={2} /></label>
          <label>Unit<input value={unit} onChange={(e) => setUnit(e.target.value)} /></label>
          <label>Default target<input type="number" min={0} step="any" value={target} onChange={(e) => setTarget(e.target.value)} /></label>
          <label>Weightage %<input type="number" min={0} max={100} value={weightage} onChange={(e) => setWeightage(e.target.value)} /></label>
          <label>Review period
            <select value={period} onChange={(e) => setPeriod(e.target.value as KpiPeriod)}>{KPI_PERIODS.map((p) => <option key={p} value={p}>{KPI_PERIOD_LABELS[p]}</option>)}</select>
          </label>
          <label>Scoring
            <select value={direction} onChange={(e) => setDirection(e.target.value as KpiDirection)}>{KPI_DIRECTIONS.map((d) => <option key={d} value={d}>{KPI_DIRECTION_LABELS[d]}</option>)}</select>
          </label>
        </div>
        <label>How it's measured<input value={measurement} onChange={(e) => setMeasurement(e.target.value)} /></label>
        {add.error && <div className="error">{(add.error as Error).message}</div>}
        <button className="btn" disabled={add.isPending}>Add template</button>
      </form>
    </>
  );
}

// ---------------------------------------------------------------- reviews list

function Reviews() {
  const { can, user } = useAuth();
  const reviewer = can('performance.review');
  const nav = useNavigate();
  const mine = useQuery({ queryKey: ['reviews', 'mine'], queryFn: () => http.get<ReviewDto[]>('/reviews?view=mine'), enabled: !!user!.employeeId });
  const team = useQuery({ queryKey: ['reviews', 'team'], queryFn: () => http.get<ReviewDto[]>('/reviews?view=team'), enabled: reviewer });
  const [starting, setStarting] = useState(false);
  const table = (rows: ReviewDto[] | undefined, showEmployee: boolean, empty: string) =>
    !rows ? <p className="muted pad">Loading…</p> : !rows.length ? <p className="muted pad">{empty}</p> : (
      <table className="clickable">
        <thead><tr>{showEmployee && <th>Employee</th>}<th>Period</th><th>Status</th><th>Reviewer</th><th>Due</th><th className="num">Rating</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} onClick={() => nav(`/performance/${r.id}`)}>
              {showEmployee && <td>{r.employee.fullName}</td>}
              <td>{r.periodLabel}<div className="small muted">{fmtDate(r.periodStart)} – {fmtDate(r.periodEnd)}</div></td>
              <td><span className={`pill ${r.status === 'DRAFT' ? 'pending' : r.status === 'SHARED' ? 'info' : 'active'}`}>{REVIEW_STATUS_LABELS[r.status]}</span></td>
              <td>{r.reviewer?.fullName ?? '—'}</td>
              <td>{r.dueDate ? fmtDate(r.dueDate) : '—'}</td>
              <td className="num">{r.rating ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  return (
    <>
      {reviewer && (
        <>
          <div className="page-head"><h3>Reviews of my team</h3>{!starting && <button className="btn" onClick={() => setStarting(true)}>Start a review</button>}</div>
          {starting && <StartReview onDone={(r) => r ? nav(`/performance/${r.id}`) : setStarting(false)} />}
          <div className="card flush">{table(team.data, true, 'No reviews yet.')}</div>
        </>
      )}
      {user!.employeeId && (
        <>
          <h3>My reviews</h3>
          <div className="card flush">{table(mine.data, false, 'No reviews for you yet.')}</div>
        </>
      )}
    </>
  );
}

function StartReview({ onDone }: { onDone: (r?: ReviewDto) => void }) {
  const { user } = useAuth();
  const team = useTeam();
  const q = quarterOf();
  const [employeeId, setEmployeeId] = useState('');
  const [periodLabel, setLabel] = useState(q.label);
  const [periodStart, setStart] = useState(q.start);
  const [periodEnd, setEnd] = useState(q.end);
  const [dueDate, setDue] = useState('');
  const save = useMutation({
    mutationFn: () => http.post<ReviewDto>('/reviews', { employeeId, periodLabel, periodStart, periodEnd, dueDate: dueDate || undefined }),
    onSuccess: (r) => onDone(r),
  });
  return (
    <form className="card" onSubmit={(e: FormEvent) => { e.preventDefault(); save.mutate(); }}>
      <h3>Start a performance review</h3>
      <div className="form-grid">
        <label>Employee
          <select value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} required>
            <option value="">Choose…</option>
            {team.data?.filter((m) => m.id !== user!.employeeId).map((m) => <option key={m.id} value={m.id}>{m.fullName} · {m.employeeCode}</option>)}
          </select>
        </label>
        <label>Period name<input value={periodLabel} onChange={(e) => setLabel(e.target.value)} required /></label>
        <label>From<input type="date" value={periodStart} onChange={(e) => setStart(e.target.value)} required /></label>
        <label>To<input type="date" value={periodEnd} min={periodStart} onChange={(e) => setEnd(e.target.value)} required /></label>
        <label>Due by (optional)<input type="date" value={dueDate} onChange={(e) => setDue(e.target.value)} /></label>
      </div>
      <p className="small muted">The employee is told the review has started and can add a self-assessment. Nothing you write is visible to them until you share it.</p>
      {save.error && <div className="error">{(save.error as Error).message}</div>}
      <div className="row">
        <button className="btn" disabled={save.isPending}>Start review</button>
        <button type="button" className="btn ghost" onClick={() => onDone()}>Cancel</button>
      </div>
    </form>
  );
}
