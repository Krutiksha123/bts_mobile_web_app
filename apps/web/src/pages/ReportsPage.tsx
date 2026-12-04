import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  MIS_SECTION_LABELS, MIS_SECTIONS, REPORT_FREQUENCIES, REPORT_FREQUENCY_LABELS, WEEKDAYS,
  type DepartmentDto, type MisReport, type MisSection, type ReportFrequency, type ReportRecipientOption, type ReportRunDetailDto, type ReportRunDto, type ReportScheduleDto, type Weekday,
} from '@bts/shared';
import { downloadFile, http } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { fmtDate, useTabs } from '../components/common';
import { MisView } from '../components/MisView';
import { localToday } from '../components/work';

type Preset = 'today' | 'week' | 'month' | 'lastMonth' | 'quarter' | 'custom';
const iso = (d: Date) => d.toLocaleDateString('en-CA');

function presetRange(p: Preset): { from: string; to: string } | null {
  const now = new Date();
  const y = now.getFullYear(); const m = now.getMonth();
  if (p === 'today') return { from: localToday(), to: localToday() };
  if (p === 'week') { const d = new Date(now); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return { from: iso(d), to: localToday() }; }
  if (p === 'month') return { from: iso(new Date(y, m, 1)), to: localToday() };
  if (p === 'lastMonth') return { from: iso(new Date(y, m - 1, 1)), to: iso(new Date(y, m, 0)) };
  if (p === 'quarter') return { from: iso(new Date(y, Math.floor(m / 3) * 3, 1)), to: localToday() };
  return null;
}

export function ReportsPage() {
  const { can } = useAuth();
  const tabs = useTabs([
    { id: 'dashboard', label: 'MIS dashboard' },
    { id: 'history', label: 'My scheduled reports' },
    { id: 'schedules', label: 'Report schedules', show: can('reports.schedule') },
  ]);
  return (
    <>
      <div className="page-head"><h1>Reports &amp; MIS</h1></div>
      {tabs.bar}
      {tabs.current === 'dashboard' && <Dashboard />}
      {tabs.current === 'history' && <History />}
      {tabs.current === 'schedules' && <Schedules />}
    </>
  );
}

function Dashboard() {
  const { can, user } = useAuth();
  const [preset, setPreset] = useState<Preset>('month');
  const [range, setRange] = useState(presetRange('month')!);
  const [departmentId, setDepartmentId] = useState('');
  const showDepts = user!.scope === 'COMPANY' || user!.scope === 'DEPARTMENT';
  const depts = useQuery({ queryKey: ['departments'], queryFn: () => http.get<DepartmentDto[]>('/departments'), enabled: showDepts, retry: false });
  const qs = `from=${range.from}&to=${range.to}${departmentId ? `&departmentId=${departmentId}` : ''}`;
  const report = useQuery({ queryKey: ['mis', qs], queryFn: () => http.get<MisReport>(`/mis?${qs}`), enabled: range.from <= range.to });
  const [exporting, setExporting] = useState('');
  const exportAs = async (format: 'xlsx' | 'pdf') => {
    setExporting(format);
    try { await downloadFile(`/mis/export?${qs}&format=${format}`, `MIS-${range.from}-to-${range.to}.${format}`); } finally { setExporting(''); }
  };
  const pick = (p: Preset) => { setPreset(p); const r = presetRange(p); if (r) setRange(r); };
  return (
    <>
      <div className="card filters">
        <div className="row wrap">
          {([['today', 'Today'], ['week', 'This week'], ['month', 'This month'], ['lastMonth', 'Last month'], ['quarter', 'This quarter'], ['custom', 'Custom']] as [Preset, string][]).map(([p, l]) => (
            <button key={p} className={`btn small ${preset === p ? '' : 'ghost'}`} onClick={() => pick(p)}>{l}</button>
          ))}
        </div>
        <div className="row wrap" style={{ marginTop: 10, alignItems: 'flex-end' }}>
          <label>From<input type="date" value={range.from} max={range.to} onChange={(e) => { setPreset('custom'); setRange({ ...range, from: e.target.value }); }} /></label>
          <label>To<input type="date" value={range.to} min={range.from} onChange={(e) => { setPreset('custom'); setRange({ ...range, to: e.target.value }); }} /></label>
          {showDepts && depts.data && (
            <label>Department
              <select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
                <option value="">{user!.scope === 'COMPANY' ? 'Whole company' : 'All I can see'}</option>
                {depts.data.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </label>
          )}
          <span style={{ flex: 1 }} />
          {can('reports.export') && (
            <div className="row" style={{ marginBottom: 10 }}>
              <button className="btn ghost" disabled={!!exporting || !report.data} onClick={() => exportAs('xlsx')}>{exporting === 'xlsx' ? 'Preparing…' : 'Export Excel'}</button>
              <button className="btn ghost" disabled={!!exporting || !report.data} onClick={() => exportAs('pdf')}>{exporting === 'pdf' ? 'Preparing…' : 'Export PDF'}</button>
            </div>
          )}
        </div>
      </div>
      {report.error && <div className="error">{(report.error as Error).message}</div>}
      {!report.data && !report.error && <p className="muted">Loading…</p>}
      {report.data && (
        <>
          <p className="small muted">{report.data.scopeLabel} · {fmtDate(report.data.periodStart)} – {fmtDate(report.data.periodEnd)} · generated {new Date(report.data.generatedAt).toLocaleTimeString()}</p>
          <MisView r={report.data} live />
        </>
      )}
    </>
  );
}

function History() {
  const runs = useQuery({ queryKey: ['report-runs'], queryFn: () => http.get<ReportRunDto[]>('/reports/runs') });
  if (!runs.data) return <p className="muted">Loading…</p>;
  if (!runs.data.length) return <p className="muted">No scheduled reports have been sent to you yet. Report schedules choose who receives them.</p>;
  return (
    <div className="card">
      <table>
        <thead><tr><th>Report</th><th>Period</th><th>Generated</th><th>Email</th></tr></thead>
        <tbody>
          {runs.data.map((r) => (
            <tr key={r.id}>
              <td><Link to={`/reports/runs/${r.id}`}>{r.name}</Link></td>
              <td>{r.periodStart === r.periodEnd ? fmtDate(r.periodStart) : `${fmtDate(r.periodStart)} – ${fmtDate(r.periodEnd)}`}</td>
              <td>{new Date(r.generatedAt).toLocaleString()}</td>
              <td className="small muted">{r.emailStatus ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ReportRunPage() {
  const { id } = useParams();
  const { can } = useAuth();
  const run = useQuery({ queryKey: ['report-runs', id], queryFn: () => http.get<ReportRunDetailDto>(`/reports/runs/${id}`) });
  if (run.error) return <div className="error">{(run.error as Error).message}</div>;
  if (!run.data) return <p className="muted">Loading…</p>;
  const r = run.data;
  const file = (f: 'xlsx' | 'pdf') => downloadFile(`/reports/runs/${r.id}/file?format=${f}`, `${r.name}-${r.periodStart}.${f}`);
  return (
    <>
      <p><Link to="/reports?tab=history">← My scheduled reports</Link></p>
      <div className="page-head">
        <div>
          <h1>{r.name}</h1>
          <p className="muted">{r.report.scopeLabel} · {r.periodStart === r.periodEnd ? fmtDate(r.periodStart) : `${fmtDate(r.periodStart)} – ${fmtDate(r.periodEnd)}`} · generated {new Date(r.generatedAt).toLocaleString()}</p>
        </div>
        {can('reports.export') && (
          <div className="row">
            <button className="btn ghost" onClick={() => file('xlsx')}>Excel</button>
            <button className="btn ghost" onClick={() => file('pdf')}>PDF</button>
          </div>
        )}
      </div>
      <p className="small muted">The figures are as they were when the report was generated. The live dashboard has the latest numbers.</p>
      <MisView r={r.report} />
    </>
  );
}

function Schedules() {
  const list = useQuery({ queryKey: ['report-schedules'], queryFn: () => http.get<ReportScheduleDto[]>('/reports/schedules') });
  const [editing, setEditing] = useState<ReportScheduleDto | 'new' | null>(null);
  if (!list.data) return <p className="muted">Loading…</p>;
  return (
    <>
      <p className="small muted">Each recipient gets their own copy, limited to what they are allowed to see. Reports cover the last full day, week (Monday to Sunday) or month before they run.</p>
      {editing ? <ScheduleForm s={editing === 'new' ? null : editing} onDone={() => setEditing(null)} /> : <button className="btn" style={{ marginBottom: 12 }} onClick={() => setEditing('new')}>New schedule</button>}
      {list.data.map((s) => <ScheduleCard key={s.id} s={s} onEdit={() => setEditing(s)} />)}
    </>
  );
}

const when = (s: Pick<ReportScheduleDto, 'frequency' | 'time' | 'weekday' | 'dayOfMonth'>) =>
  s.frequency === 'DAILY' ? `Every working day at ${s.time}`
    : s.frequency === 'WEEKLY' ? `Every ${s.weekday ? s.weekday[0] + s.weekday.slice(1).toLowerCase() : 'Mon'} at ${s.time}`
      : `On day ${s.dayOfMonth} of each month at ${s.time}`;

function ScheduleCard({ s, onEdit }: { s: ReportScheduleDto; onEdit(): void }) {
  const qc = useQueryClient();
  const run = useMutation({
    mutationFn: () => http.post<{ generated: number; period: { start: string; end: string } }>(`/reports/schedules/${s.id}/run`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['report-runs'] }); },
  });
  const next = s.nextRunAt ? new Date(s.nextRunAt) : null;
  return (
    <div className="card">
      <div className="row between">
        <div>
          <h3 style={{ margin: 0 }}>{s.name} {!s.isActive && <span className="pill inactive">Paused</span>}</h3>
          <div className="small muted">{when(s)} · {s.sections.map((x) => MIS_SECTION_LABELS[x]).join(', ')}</div>
        </div>
        <div className="row">
          <button className="btn ghost small" disabled={run.isPending || !s.recipients.length} onClick={() => run.mutate()}>{run.isPending ? 'Sending…' : 'Send now'}</button>
          <button className="btn ghost small" onClick={onEdit}>Edit</button>
        </div>
      </div>
      <p className="small" style={{ marginBottom: 0 }}>
        <b>To:</b> {s.recipients.length ? s.recipients.map((r) => r.fullName).join(', ') : <span className="warn">No recipients yet</span>}
        {' · '}<b>Attachments:</b> {[s.attachExcel && 'Excel', s.attachPdf && 'PDF'].filter(Boolean).join(' and ') || 'none, link only'}
        {s.isActive && next && <> · <b>Next:</b> {next < new Date() ? 'due now' : next.toLocaleString()}</>}
      </p>
      {run.data && <div className="success">Sent {run.data.generated} report{run.data.generated === 1 ? '' : 's'} for {run.data.period.start === run.data.period.end ? fmtDate(run.data.period.start) : `${fmtDate(run.data.period.start)} – ${fmtDate(run.data.period.end)}`}.</div>}
      {run.error && <div className="error">{(run.error as Error).message}</div>}
    </div>
  );
}

function ScheduleForm({ s, onDone }: { s: ReportScheduleDto | null; onDone(): void }) {
  const qc = useQueryClient();
  const people = useQuery({ queryKey: ['report-recipients'], queryFn: () => http.get<ReportRecipientOption[]>('/reports/recipients') });
  const [name, setName] = useState(s?.name ?? '');
  const [frequency, setFrequency] = useState<ReportFrequency>(s?.frequency ?? 'WEEKLY');
  const [time, setTime] = useState(s?.time ?? '09:00');
  const [weekday, setWeekday] = useState<Weekday>(s?.weekday ?? 'MON');
  const [dayOfMonth, setDay] = useState(s?.dayOfMonth ?? 1);
  const [sections, setSections] = useState<MisSection[]>(s?.sections ?? ['attendance', 'tasks', 'projects']);
  const [recipients, setRecipients] = useState<string[]>(s?.recipients.map((r) => r.id) ?? []);
  const [attachExcel, setExcel] = useState(s?.attachExcel ?? true);
  const [attachPdf, setPdf] = useState(s?.attachPdf ?? true);
  const [isActive, setActive] = useState(s?.isActive ?? true);
  const body = { name, frequency, time, weekday: frequency === 'WEEKLY' ? weekday : null, dayOfMonth: frequency === 'MONTHLY' ? dayOfMonth : null, sections, recipientUserIds: recipients, attachExcel, attachPdf, isActive };
  const refresh = () => { qc.invalidateQueries({ queryKey: ['report-schedules'] }); onDone(); };
  const save = useMutation({ mutationFn: () => (s ? http.patch(`/reports/schedules/${s.id}`, body) : http.post('/reports/schedules', body)), onSuccess: refresh });
  const remove = useMutation({ mutationFn: () => http.del(`/reports/schedules/${s!.id}`), onSuccess: refresh });
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  return (
    <form className="card" onSubmit={(e: FormEvent) => { e.preventDefault(); save.mutate(); }}>
      <h3>{s ? 'Edit schedule' : 'New report schedule'}</h3>
      <div className="form-grid">
        <label>Name<input value={name} onChange={(e) => setName(e.target.value)} required minLength={3} /></label>
        <label>Frequency
          <select value={frequency} onChange={(e) => setFrequency(e.target.value as ReportFrequency)}>
            {REPORT_FREQUENCIES.map((f) => <option key={f} value={f}>{REPORT_FREQUENCY_LABELS[f]}</option>)}
          </select>
        </label>
        {frequency === 'WEEKLY' && (
          <label>Day<select value={weekday} onChange={(e) => setWeekday(e.target.value as Weekday)}>{WEEKDAYS.map((d) => <option key={d} value={d}>{d[0] + d.slice(1).toLowerCase()}</option>)}</select></label>
        )}
        {frequency === 'MONTHLY' && <label>Day of month<input type="number" min={1} max={28} value={dayOfMonth} onChange={(e) => setDay(Number(e.target.value))} /></label>}
        <label>Time (company time zone)<input type="time" value={time} onChange={(e) => setTime(e.target.value)} required /></label>
      </div>
      <fieldset className="checks"><legend>Sections</legend>
        {MIS_SECTIONS.map((x) => (
          <label key={x} className="check"><input type="checkbox" checked={sections.includes(x)} onChange={() => setSections(toggle(sections, x))} />{MIS_SECTION_LABELS[x]}</label>
        ))}
      </fieldset>
      <fieldset className="checks"><legend>Recipients (people who can view reports)</legend>
        {people.data?.map((p) => (
          <label key={p.id} className="check"><input type="checkbox" checked={recipients.includes(p.id)} onChange={() => setRecipients(toggle(recipients, p.id))} />{p.fullName} <span className="muted small">({p.roles.join(', ').toLowerCase().replace(/_/g, ' ')})</span></label>
        ))}
      </fieldset>
      <fieldset className="checks"><legend>Email</legend>
        <label className="check"><input type="checkbox" checked={attachExcel} onChange={() => setExcel(!attachExcel)} />Attach Excel</label>
        <label className="check"><input type="checkbox" checked={attachPdf} onChange={() => setPdf(!attachPdf)} />Attach PDF</label>
        <label className="check"><input type="checkbox" checked={isActive} onChange={() => setActive(!isActive)} />Active</label>
      </fieldset>
      <p className="small muted">The Performance section is left out for recipients who don't review people, such as HR.</p>
      {(save.error || remove.error) && <div className="error">{((save.error || remove.error) as Error).message}</div>}
      <div className="row">
        <button className="btn" disabled={save.isPending || !sections.length || !recipients.length}>Save</button>
        <button type="button" className="btn ghost" onClick={onDone}>Cancel</button>
        {s && <button type="button" className="btn ghost" style={{ marginLeft: 'auto' }} onClick={() => window.confirm(`Delete "${s.name}"?`) && remove.mutate()}>Delete</button>}
      </div>
    </form>
  );
}
