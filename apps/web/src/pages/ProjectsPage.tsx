import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { PROJECT_STATUSES, PROJECT_STATUS_LABELS, type ProjectDto, type ProjectStatus, type ProjectSummaryDto, type TaskDto } from '@bts/shared';
import { http } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { fmtDate } from '../components/common';
import { Progress, ProjectStatusPill, TaskForm, TaskTable, localToday, useTeam } from '../components/work';

export function ProjectsPage() {
  const { can } = useAuth();
  const [status, setStatus] = useState('');
  const [mine, setMine] = useState(false);
  const [creating, setCreating] = useState(false);
  const nav = useNavigate();
  const list = useQuery({
    queryKey: ['projects', 'list', status, mine],
    queryFn: () => http.get<ProjectSummaryDto[]>(`/projects?${new URLSearchParams({ ...(status ? { status } : {}), ...(mine ? { mine: 'true' } : {}) })}`),
  });
  return (
    <>
      <div className="page-head">
        <h1>Projects</h1>
        {can('projects.manage') && !creating && <button className="btn" onClick={() => setCreating(true)}>New project</button>}
      </div>
      {creating && <ProjectForm onDone={(p) => nav(`/projects/${p.id}`)} onCancel={() => setCreating(false)} />}
      <div className="filters">
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          {PROJECT_STATUSES.map((s) => <option key={s} value={s}>{PROJECT_STATUS_LABELS[s]}</option>)}
        </select>
        <label className="check"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> Only projects I'm on</label>
      </div>
      <div className="card flush">
        {list.data && !list.data.length && <p className="muted pad">No projects yet.</p>}
        {!!list.data?.length && (
          <table>
            <thead>
              <tr><th>Project</th><th>Owner</th><th>Status</th><th>Progress</th><th className="num">Open</th><th className="num">Overdue</th><th>Milestones</th><th>End date</th></tr>
            </thead>
            <tbody>
              {list.data.map((p) => (
                <tr key={p.id}>
                  <td><Link to={`/projects/${p.id}`}>{p.name}</Link><div className="small muted">{p.code}{p.client ? ` · ${p.client}` : ''}</div></td>
                  <td>{p.owner?.fullName ?? '—'}</td>
                  <td><ProjectStatusPill status={p.status} /></td>
                  <td style={{ minWidth: 140 }}><Progress value={p.progress.percent} label={p.progress.percent === null ? 'No tasks' : `${p.progress.percent}% · ${p.progress.completedTasks}/${p.progress.totalTasks}`} /></td>
                  <td className="num">{p.progress.openTasks}</td>
                  <td className={`num ${p.progress.overdueTasks ? 'overdue' : ''}`}>{p.progress.overdueTasks}</td>
                  <td>{p.progress.milestonesDone}/{p.progress.milestonesTotal}{p.progress.delayedMilestones > 0 && <span className="pill inactive" style={{ marginLeft: 6 }}>{p.progress.delayedMilestones} delayed</span>}</td>
                  <td className={p.endDate && p.endDate < localToday() && p.status === 'ACTIVE' ? 'overdue' : ''}>{p.endDate ? fmtDate(p.endDate) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}

function ProjectForm({ project, onDone, onCancel }: { project?: ProjectDto; onDone: (p: ProjectDto) => void; onCancel: () => void }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const team = useTeam();
  const [code, setCode] = useState(project?.code ?? '');
  const [name, setName] = useState(project?.name ?? '');
  const [client, setClient] = useState(project?.client ?? '');
  const [description, setDescription] = useState(project?.description ?? '');
  const [ownerId, setOwnerId] = useState(project?.owner?.id ?? user!.employeeId ?? '');
  const [status, setStatus] = useState<ProjectStatus>(project?.status ?? 'PLANNED');
  const [startDate, setStartDate] = useState(project?.startDate ?? '');
  const [endDate, setEndDate] = useState(project?.endDate ?? '');
  const save = useMutation({
    mutationFn: () => {
      const body = { code, name, client: client || null, description: description || null, ownerId: ownerId || undefined, status, startDate: startDate || null, endDate: endDate || null };
      return project ? http.patch<ProjectDto>(`/projects/${project.id}`, body) : http.post<ProjectDto>('/projects', body);
    },
    onSuccess: (p) => { qc.invalidateQueries({ queryKey: ['projects'] }); onDone(p); },
  });
  return (
    <form className="card" onSubmit={(e: FormEvent) => { e.preventDefault(); save.mutate(); }}>
      <h3>{project ? 'Edit project' : 'New project'}</h3>
      <div className="form-grid">
        <label>Code<input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} required pattern="[A-Z0-9-]{2,20}" title="2-20 capital letters, digits or -" placeholder="BMS-01" /></label>
        <label>Name<input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} /></label>
        <label>Client<input value={client} onChange={(e) => setClient(e.target.value)} /></label>
        <label>Owner
          <select value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
            {team.data?.map((o) => <option key={o.id} value={o.id}>{o.id === user!.employeeId ? `Me (${o.fullName})` : o.fullName}</option>)}
          </select>
        </label>
        <label>Status
          <select value={status} onChange={(e) => setStatus(e.target.value as ProjectStatus)}>
            {PROJECT_STATUSES.map((s) => <option key={s} value={s}>{PROJECT_STATUS_LABELS[s]}</option>)}
          </select>
        </label>
        <div className="form-grid tight">
          <label>Start<input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} /></label>
          <label>End<input type="date" value={endDate} min={startDate || undefined} onChange={(e) => setEndDate(e.target.value)} /></label>
        </div>
      </div>
      <label>Description<textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} /></label>
      {save.error && <div className="error">{(save.error as Error).message}</div>}
      <div className="row">
        <button className="btn" disabled={save.isPending}>{project ? 'Save changes' : 'Create project'}</button>
        <button type="button" className="btn ghost" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

export function ProjectDetailPage() {
  const { id } = useParams();
  const { user, can } = useAuth();
  const qc = useQueryClient();
  const project = useQuery({ queryKey: ['projects', id], queryFn: () => http.get<ProjectDto>(`/projects/${id}`) });
  const tasks = useQuery({ queryKey: ['tasks', 'list', 'project', id], queryFn: () => http.get<TaskDto[]>(`/tasks?view=team&projectId=${id}`) });
  const [editing, setEditing] = useState(false);
  const [addingTask, setAddingTask] = useState(false);
  const set = (p: ProjectDto) => { qc.setQueryData(['projects', id], p); qc.invalidateQueries({ queryKey: ['projects', 'list'] }); };

  if (project.isLoading) return <p className="muted">Loading…</p>;
  if (project.error || !project.data) return <div className="error">{(project.error as Error)?.message ?? 'Project not found'}</div>;
  const p = project.data;
  const closed = p.status === 'COMPLETED' || p.status === 'CANCELLED';

  return (
    <>
      <p><Link to="/projects">← Projects</Link></p>
      <div className="page-head">
        <div>
          <h1>{p.name}</h1>
          <div className="row wrap"><span className="muted">{p.code}{p.client ? ` · ${p.client}` : ''}</span><ProjectStatusPill status={p.status} /></div>
        </div>
        {p.canManage && !editing && <button className="btn ghost" onClick={() => setEditing(true)}>Edit</button>}
      </div>
      {editing && <ProjectForm project={p} onDone={(n) => { set(n); setEditing(false); }} onCancel={() => setEditing(false)} />}

      <div className="stats">
        <div className="stat"><span>Progress</span><b>{p.progress.percent === null ? '—' : `${p.progress.percent}%`}</b><small className="muted">{p.progress.completedTasks} of {p.progress.totalTasks} tasks done</small></div>
        <div className="stat"><span>Open tasks</span><b>{p.progress.openTasks}</b><small className="muted">{p.progress.blockedTasks} blocked</small></div>
        <div className="stat"><span>Overdue tasks</span><b className={p.progress.overdueTasks ? 'warn' : ''}>{p.progress.overdueTasks}</b></div>
        <div className="stat"><span>Milestones</span><b>{p.progress.milestonesDone}/{p.progress.milestonesTotal}</b><small className="muted">{p.progress.delayedMilestones} delayed</small></div>
      </div>

      <div className="grid2">
        <div className="card">
          <div className="field"><span>Owner</span><b>{p.owner?.fullName ?? '—'}</b></div>
          <div className="field"><span>Start</span><span>{p.startDate ? fmtDate(p.startDate) : '—'}</span></div>
          <div className="field"><span>End</span><span>{p.endDate ? fmtDate(p.endDate) : '—'}</span></div>
          {p.description && <p className="prewrap">{p.description}</p>}
          <Members p={p} onSaved={set} />
        </div>
        <Milestones p={p} onSaved={set} />
      </div>

      <div className="page-head">
        <h3>Tasks</h3>
        {user!.employeeId && !closed && !addingTask && (can('tasks.assign') || p.members.some((m) => m.id === user!.employeeId)) && (
          <button className="btn small" onClick={() => setAddingTask(true)}>Add task</button>
        )}
      </div>
      {addingTask && <TaskForm projectId={p.id} onDone={() => { setAddingTask(false); qc.invalidateQueries({ queryKey: ['projects', id] }); }} onCancel={() => setAddingTask(false)} />}
      <div className="card flush"><TaskTable tasks={tasks.data} showProject={false} empty="No tasks you can see in this project yet." /></div>
    </>
  );
}

function Members({ p, onSaved }: { p: ProjectDto; onSaved: (p: ProjectDto) => void }) {
  const [editing, setEditing] = useState(false);
  const team = useTeam(editing);
  const [selected, setSelected] = useState<Record<string, string | null>>({});
  const save = useMutation({
    mutationFn: () => http.put<ProjectDto>(`/projects/${p.id}/members`, { members: Object.entries(selected).map(([employeeId, role]) => ({ employeeId, role: role || null })) }),
    onSuccess: (n) => { setEditing(false); onSaved(n); },
  });
  const start = () => { setSelected(Object.fromEntries(p.members.map((m) => [m.id, m.role]))); setEditing(true); };
  const people = [...(team.data ?? []).map((e) => ({ id: e.id, fullName: e.fullName })), ...p.members.filter((m) => !team.data?.some((e) => e.id === m.id))];

  return (
    <>
      <div className="row between" style={{ marginTop: 12 }}>
        <h3>Team ({p.members.length})</h3>
        {p.canManage && !editing && <button className="btn ghost small" onClick={start}>Edit team</button>}
      </div>
      {!editing && (
        <ul className="plain">
          {p.members.map((m) => <li key={m.id}>{m.fullName} <span className="muted small">{m.employeeCode}{m.role ? ` · ${m.role}` : ''}</span></li>)}
        </ul>
      )}
      {editing && (
        <>
          <ul className="plain member-pick">
            {people.map((e) => (
              <li key={e.id} className="row">
                <label className="check"><input type="checkbox" checked={e.id in selected} onChange={(ev) => {
                  const n = { ...selected };
                  if (ev.target.checked) n[e.id] = null; else delete n[e.id];
                  setSelected(n);
                }} /> {e.fullName}</label>
                {e.id in selected && <input className="small" placeholder="Role (optional)" value={selected[e.id] ?? ''} onChange={(ev) => setSelected({ ...selected, [e.id]: ev.target.value })} />}
              </li>
            ))}
          </ul>
          {save.error && <div className="error">{(save.error as Error).message}</div>}
          <div className="row">
            <button className="btn small" disabled={save.isPending} onClick={() => save.mutate()}>Save team</button>
            <button className="btn ghost small" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </>
      )}
    </>
  );
}

function Milestones({ p, onSaved }: { p: ProjectDto; onSaved: (p: ProjectDto) => void }) {
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState('');
  const add = useMutation({
    mutationFn: () => http.post<ProjectDto>(`/projects/${p.id}/milestones`, { title, dueDate: dueDate || null, sortOrder: p.milestones.length + 1 }),
    onSuccess: (n) => { setTitle(''); setDueDate(''); onSaved(n); },
  });
  const toggle = useMutation({
    mutationFn: (m: { id: string; done: boolean }) => http.patch<ProjectDto>(`/milestones/${m.id}`, { done: m.done }),
    onSuccess: onSaved,
  });
  const remove = useMutation({ mutationFn: (mid: string) => http.del<ProjectDto>(`/milestones/${mid}`), onSuccess: onSaved });
  const error = (add.error || toggle.error || remove.error) as Error | null;

  return (
    <div className="card">
      <h3>Milestones</h3>
      {!p.milestones.length && <p className="muted">No milestones yet.</p>}
      <ul className="plain">
        {p.milestones.map((m) => (
          <li key={m.id} className="request">
            <div className="row between" style={{ width: '100%' }}>
              <strong>{m.title}</strong>
              <span>
                {m.completedAt ? <span className="pill active">Done</span> : m.delayed ? <span className="pill inactive">Delayed</span> : <span className="pill muted">Open</span>}
              </span>
            </div>
            <div className="small muted">
              {m.dueDate ? `Due ${fmtDate(m.dueDate)}` : 'No due date'} · {m.completedTaskCount}/{m.taskCount} tasks done
            </div>
            {p.canManage && (
              <div className="row">
                <button className="btn ghost small" onClick={() => toggle.mutate({ id: m.id, done: !m.completedAt })}>{m.completedAt ? 'Reopen' : 'Mark done'}</button>
                <button className="btn ghost small" onClick={() => window.confirm(`Delete milestone "${m.title}"? Tasks stay in the project.`) && remove.mutate(m.id)}>Delete</button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {p.canManage && (
        <form className="row wrap inline-form" onSubmit={(e: FormEvent) => { e.preventDefault(); add.mutate(); }}>
          <input placeholder="New milestone" value={title} onChange={(e) => setTitle(e.target.value)} required minLength={2} />
          <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          <button className="btn small" disabled={add.isPending}>Add</button>
        </form>
      )}
      {error && <div className="error">{error.message}</div>}
    </div>
  );
}
