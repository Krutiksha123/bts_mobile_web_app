import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ONBOARDING_OWNER_LABELS,
  ONBOARDING_OWNERS,
  type EmployeeDto,
  type OnboardingDto,
  type OnboardingItemDto,
  type OnboardingOwner,
  type OnboardingSummaryDto,
  type OnboardingTemplateItemDto,
  type Paginated,
} from '@bts/shared';
import { ApiError, downloadFile, http } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { fmtDate, useTabs } from '../components/common';
import { Progress } from '../components/work';

export function OnboardingPage() {
  const { can } = useAuth();
  const hr = can('onboarding.manage');
  const tabs = useTabs([
    { id: 'open', label: 'In progress' },
    { id: 'completed', label: 'Completed' },
    { id: 'template', label: 'Joining checklist template', show: hr },
  ]);
  return (
    <>
      <h1>Onboarding</h1>
      {tabs.bar}
      {tabs.current !== 'template' && <Checklists status={tabs.current as 'open' | 'completed'} />}
      {tabs.current === 'template' && <Template />}
    </>
  );
}

function Checklists({ status }: { status: 'open' | 'completed' }) {
  const { can } = useAuth();
  const nav = useNavigate();
  const list = useQuery({ queryKey: ['onboarding', 'list', status], queryFn: () => http.get<OnboardingSummaryDto[]>(`/onboarding?status=${status}`) });
  return (
    <>
      {can('onboarding.manage') && status === 'open' && <StartForm />}
      <div className="card flush">
        {list.data && !list.data.length && <p className="muted pad">{status === 'open' ? 'Nobody is onboarding right now.' : 'No completed onboarding yet.'}</p>}
        {!!list.data?.length && (
          <table className="clickable">
            <thead><tr><th>Employee</th><th>Department</th><th>Joined</th><th>Progress</th><th className="num">Overdue items</th></tr></thead>
            <tbody>
              {list.data.map((c) => (
                <tr key={c.id} onClick={() => nav(`/onboarding/${c.employee.id}`)}>
                  <td>{c.employee.fullName} <span className="small muted">{c.employee.employeeCode}</span></td>
                  <td>{c.employee.department ?? '—'}</td>
                  <td>{fmtDate(c.employee.dateOfJoining)}</td>
                  <td style={{ minWidth: 160 }}><Progress value={c.percent} label={`${c.done}/${c.total}`} /></td>
                  <td className={`num ${c.overdue ? 'overdue' : ''}`}>{c.overdue}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}

function StartForm() {
  const qc = useQueryClient();
  const nav = useNavigate();
  const emps = useQuery({
    queryKey: ['employees', 'recent-joiners'],
    queryFn: () => http.get<Paginated<EmployeeDto>>('/employees?status=ACTIVE&pageSize=200').then((r) => r.items),
  });
  const all = useQuery({ queryKey: ['onboarding', 'list', 'all'], queryFn: () => http.get<OnboardingSummaryDto[]>('/onboarding?status=all') });
  const started = new Set(all.data?.map((c) => c.employee.id));
  const [employeeId, setEmployeeId] = useState('');
  const start = useMutation({
    mutationFn: () => http.post<OnboardingDto>('/onboarding', { employeeId }),
    onSuccess: (c) => { qc.invalidateQueries({ queryKey: ['onboarding'] }); nav(`/onboarding/${c.employee.id}`); },
  });
  return (
    <form className="row wrap" style={{ marginBottom: 12 }} onSubmit={(e: FormEvent) => { e.preventDefault(); start.mutate(); }}>
      <span className="small muted">New employees get a checklist automatically. To start one for an existing employee:</span>
      <select value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} required>
        <option value="">Choose employee…</option>
        {emps.data?.filter((e) => !started.has(e.id)).map((e) => <option key={e.id} value={e.id}>{e.fullName} · {e.employeeCode}</option>)}
      </select>
      <button className="btn small" disabled={start.isPending}>Start onboarding</button>
      {start.error && <span className="error">{(start.error as Error).message}</span>}
    </form>
  );
}

const STATUS_LABEL = { PENDING: 'To do', SUBMITTED: 'Submitted, awaiting HR', DONE: 'Done' } as const;
const STATUS_TONE = { PENDING: 'muted', SUBMITTED: 'pending', DONE: 'active' } as const;

/** /onboarding/:employeeId for HR and managers, /onboarding/me for the employee. */
export function ChecklistPage() {
  const { employeeId } = useParams();
  const { can, user } = useAuth();
  const qc = useQueryClient();
  const me = !employeeId || employeeId === 'me' || employeeId === user!.employeeId;
  const key = ['onboarding', 'detail', me ? 'me' : employeeId];
  const c = useQuery({
    queryKey: key,
    queryFn: () => http.get<OnboardingDto>(me ? '/onboarding/me' : `/onboarding/employees/${employeeId}`),
    retry: (n, e) => !(e instanceof ApiError && e.status === 404) && n < 2,
  });
  const set = (d: OnboardingDto) => { qc.setQueryData(key, d); qc.invalidateQueries({ queryKey: ['onboarding', 'list'] }); };
  const [adding, setAdding] = useState(false);

  if (c.isLoading) return <p className="muted">Loading…</p>;
  if (c.error) {
    return (
      <>
        <h1>Onboarding</h1>
        <div className="card"><p className="muted">{me ? 'You have no joining checklist.' : 'No onboarding checklist for this employee.'}</p></div>
      </>
    );
  }
  const d = c.data!;
  const groups = ONBOARDING_OWNERS.map((o) => ({ owner: o, items: d.items.filter((i) => i.owner === o) })).filter((g) => g.items.length);

  return (
    <>
      {!me && <p><Link to="/onboarding">← Onboarding</Link></p>}
      <h1>{me ? 'My joining checklist' : `Onboarding: ${d.employee.fullName}`}</h1>
      <p className="muted">
        Joined {fmtDate(d.employee.dateOfJoining)}{d.employee.department ? ` · ${d.employee.department}` : ''}{d.employee.manager ? ` · Manager: ${d.employee.manager}` : ''}
        {d.completedAt ? ` · Completed ${new Date(d.completedAt).toLocaleDateString()}` : ''}
      </p>
      <div className="stats">
        <div className="stat"><span>Progress</span><b>{d.percent}%</b><small className="muted">{d.done} of {d.total} done</small></div>
        <div className="stat"><span>Overdue</span><b className={d.overdue ? 'warn' : ''}>{d.overdue}</b></div>
      </div>
      {groups.map((g) => (
        <div className="card" key={g.owner}>
          <h3>{g.owner === 'EMPLOYEE' ? (me ? 'For you' : 'For the employee') : g.owner === 'MANAGER' ? 'For the manager' : 'For HR'}</h3>
          <ul className="plain">{g.items.map((i) => <Item key={i.id} i={i} me={me} onSaved={set} />)}</ul>
        </div>
      ))}
      {can('onboarding.manage') && !me && (adding ? <AddItem checklistId={d.id} onSaved={(n) => { set(n); setAdding(false); }} onCancel={() => setAdding(false)} /> : (
        <button className="btn ghost" onClick={() => setAdding(true)}>Add an item for this person</button>
      ))}
    </>
  );
}

function Item({ i, me, onSaved }: { i: OnboardingItemDto; me: boolean; onSaved: (d: OnboardingDto) => void }) {
  const { can } = useAuth();
  const hr = can('onboarding.manage');
  const fileRef = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState('');
  const status = useMutation({ mutationFn: (s: 'PENDING' | 'SUBMITTED' | 'DONE') => http.patch<OnboardingDto>(`/onboarding/items/${i.id}`, { status: s }), onSuccess: onSaved });
  const upload = useMutation({
    mutationFn: (f: File) => { const fd = new FormData(); fd.append('file', f); return http.upload<OnboardingDto>(`/onboarding/items/${i.id}/file`, fd); },
    onSuccess: (d) => { if (fileRef.current) fileRef.current.value = ''; onSaved(d); },
  });
  const remove = useMutation({ mutationFn: () => http.del<OnboardingDto>(`/onboarding/items/${i.id}`), onSuccess: onSaved });
  const error = err || ((status.error || upload.error || remove.error) as Error | null)?.message;
  return (
    <li className="request">
      <div className="row between" style={{ width: '100%' }}>
        <strong>{i.title}{i.isDocument && <span className="pill muted" style={{ marginLeft: 6 }}>Document</span>}</strong>
        <span className={`pill ${STATUS_TONE[i.status]}`}>{STATUS_LABEL[i.status]}</span>
      </div>
      <div className={`small ${i.overdue ? 'overdue' : 'muted'}`}>
        {i.dueDate ? `Due ${fmtDate(i.dueDate)}` : 'No due date'}{i.overdue ? ' · overdue' : ''}{i.doneBy ? ` · ${i.status === 'DONE' ? 'Done' : 'Submitted'} by ${i.doneBy}` : ''}
      </div>
      {i.description && <div className="small">{i.description}</div>}
      {i.hasFile && (me || hr) && (
        <button className="link small" onClick={() => downloadFile(`/onboarding/items/${i.id}/file`, i.fileName ?? 'document').catch((e) => setErr(e.message))}>{i.fileName}</button>
      )}
      {i.hasFile && !me && !hr && <span className="small muted">Document uploaded (visible to HR)</span>}
      {i.canAct && (
        <div className="row wrap">
          {i.isDocument && (me || hr) && i.status !== 'DONE' && (
            <label className="btn ghost small" style={{ margin: 0 }}>
              {i.hasFile ? 'Replace file' : 'Upload file'}
              <input ref={fileRef} type="file" hidden onChange={(e) => {
                setErr('');
                const f = e.target.files?.[0];
                if (!f) return;
                if (f.size > 10 * 1024 * 1024) { setErr('Files can be up to 10 MB.'); return; }
                upload.mutate(f);
              }} />
            </label>
          )}
          {i.isDocument && !hr && i.status === 'PENDING' && <button className="btn ghost small" onClick={() => status.mutate('SUBMITTED')}>Mark as handed in</button>}
          {(!i.isDocument || hr) && i.status !== 'DONE' && <button className="btn small" onClick={() => status.mutate('DONE')}>{i.isDocument ? 'Verify' : 'Mark done'}</button>}
          {i.status !== 'PENDING' && (hr || !i.isDocument) && <button className="btn ghost small" onClick={() => status.mutate('PENDING')}>Reopen</button>}
          {hr && !me && <button className="btn ghost small" onClick={() => window.confirm(`Remove "${i.title}" from this checklist?`) && remove.mutate()}>Remove</button>}
        </div>
      )}
      {upload.isPending && <span className="small muted">Uploading…</span>}
      {error && <div className="error">{error}</div>}
    </li>
  );
}

function AddItem({ checklistId, onSaved, onCancel }: { checklistId: string; onSaved: (d: OnboardingDto) => void; onCancel: () => void }) {
  const [title, setTitle] = useState('');
  const [owner, setOwner] = useState<OnboardingOwner>('HR');
  const [isDocument, setDoc] = useState(false);
  const [dueDate, setDue] = useState('');
  const add = useMutation({ mutationFn: () => http.post<OnboardingDto>(`/onboarding/checklists/${checklistId}/items`, { title, owner, isDocument, dueDate: dueDate || null }), onSuccess: onSaved });
  return (
    <form className="card" onSubmit={(e: FormEvent) => { e.preventDefault(); add.mutate(); }}>
      <h3>Add an item</h3>
      <div className="form-grid">
        <label>Title<input value={title} onChange={(e) => setTitle(e.target.value)} required minLength={2} /></label>
        <label>Who does it<select value={owner} onChange={(e) => setOwner(e.target.value as OnboardingOwner)}>{ONBOARDING_OWNERS.map((o) => <option key={o} value={o}>{ONBOARDING_OWNER_LABELS[o]}</option>)}</select></label>
        <label>Due<input type="date" value={dueDate} onChange={(e) => setDue(e.target.value)} /></label>
      </div>
      <label className="check"><input type="checkbox" checked={isDocument} onChange={(e) => setDoc(e.target.checked)} /> Needs a document upload</label>
      {add.error && <div className="error">{(add.error as Error).message}</div>}
      <div className="row"><button className="btn" disabled={add.isPending}>Add</button><button type="button" className="btn ghost" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

function Template() {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ['onboarding', 'template'], queryFn: () => http.get<OnboardingTemplateItemDto[]>('/onboarding/template') });
  const [title, setTitle] = useState('');
  const [owner, setOwner] = useState<OnboardingOwner>('HR');
  const [isDocument, setDoc] = useState(false);
  const [offset, setOffset] = useState('0');
  const add = useMutation({
    mutationFn: () => http.post('/onboarding/template', { title, owner, isDocument, dueOffsetDays: Number(offset), sortOrder: (list.data?.length ?? 0) + 1 }),
    onSuccess: () => { setTitle(''); setDoc(false); setOffset('0'); qc.invalidateQueries({ queryKey: ['onboarding', 'template'] }); },
  });
  const toggle = useMutation({
    mutationFn: (t: OnboardingTemplateItemDto) => http.patch(`/onboarding/template/${t.id}`, { isActive: !t.isActive }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['onboarding', 'template'] }),
  });
  const due = (n: number) => (n === 0 ? 'On joining day' : n > 0 ? `${n} day${n === 1 ? '' : 's'} after joining` : `${-n} day${n === -1 ? '' : 's'} before joining`);
  return (
    <>
      <p className="muted small">New checklists copy the active items below. Changing the template does not change checklists already started.</p>
      <div className="card flush">
        <table>
          <thead><tr><th>Item</th><th>Who</th><th>Due</th><th /></tr></thead>
          <tbody>
            {list.data?.map((t) => (
              <tr key={t.id} className={t.isActive ? '' : 'dim'}>
                <td>{t.title}{t.isDocument && <span className="pill muted" style={{ marginLeft: 6 }}>Document</span>}</td>
                <td>{ONBOARDING_OWNER_LABELS[t.owner]}</td>
                <td>{due(t.dueOffsetDays)}</td>
                <td><button className="btn ghost small" onClick={() => toggle.mutate(t)}>{t.isActive ? 'Remove' : 'Restore'}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <form className="card" onSubmit={(e: FormEvent) => { e.preventDefault(); add.mutate(); }}>
        <h3>Add to template</h3>
        <div className="form-grid">
          <label>Title<input value={title} onChange={(e) => setTitle(e.target.value)} required minLength={2} /></label>
          <label>Who does it<select value={owner} onChange={(e) => setOwner(e.target.value as OnboardingOwner)}>{ONBOARDING_OWNERS.map((o) => <option key={o} value={o}>{ONBOARDING_OWNER_LABELS[o]}</option>)}</select></label>
          <label>Days after joining (negative = before)<input type="number" min={-60} max={180} value={offset} onChange={(e) => setOffset(e.target.value)} /></label>
        </div>
        <label className="check"><input type="checkbox" checked={isDocument} onChange={(e) => setDoc(e.target.checked)} /> Needs a document upload</label>
        {add.error && <div className="error">{(add.error as Error).message}</div>}
        <button className="btn" disabled={add.isPending}>Add item</button>
      </form>
    </>
  );
}
