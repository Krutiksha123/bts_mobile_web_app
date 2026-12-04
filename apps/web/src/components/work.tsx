import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  PROJECT_STATUS_LABELS,
  TASK_PRIORITIES,
  TASK_STATUS_LABELS,
  type EmployeeDto,
  type Paginated,
  type ProjectDto,
  type ProjectStatus,
  type ProjectSummaryDto,
  type TaskDetailDto,
  type TaskDto,
  type TaskPriority,
  type TaskStatus,
} from '@bts/shared';
import { http } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { fmtDate } from './common';

const TASK_TONE: Record<TaskStatus, string> = {
  NOT_STARTED: 'muted', IN_PROGRESS: 'info', BLOCKED: 'inactive', SUBMITTED: 'pending', COMPLETED: 'active', CANCELLED: 'muted',
};
export function TaskStatusPill({ status }: { status: TaskStatus }) {
  return <span className={`pill ${TASK_TONE[status]}`}>{TASK_STATUS_LABELS[status]}</span>;
}

const PRIORITY_TONE: Record<TaskPriority, string> = { LOW: 'muted', MEDIUM: 'info', HIGH: 'pending', CRITICAL: 'inactive' };
export const priorityLabel = (p: TaskPriority) => p[0] + p.slice(1).toLowerCase();
export function PriorityPill({ priority }: { priority: TaskPriority }) {
  return <span className={`pill ${PRIORITY_TONE[priority]}`}>{priorityLabel(priority)}</span>;
}

const PROJECT_TONE: Record<ProjectStatus, string> = { PLANNED: 'muted', ACTIVE: 'info', ON_HOLD: 'pending', COMPLETED: 'active', CANCELLED: 'muted' };
export function ProjectStatusPill({ status }: { status: ProjectStatus }) {
  return <span className={`pill ${PROJECT_TONE[status]}`}>{PROJECT_STATUS_LABELS[status]}</span>;
}

export function Progress({ value, label }: { value: number | null; label?: string }) {
  return (
    <div className="progress" title={value === null ? 'No tasks yet' : `${value}%`}>
      <div className="progress-track"><div className="progress-fill" style={{ width: `${value ?? 0}%` }} /></div>
      <span className="small muted">{label ?? (value === null ? '—' : `${value}%`)}</span>
    </div>
  );
}

export const localToday = () => new Date().toLocaleDateString('en-CA');

/** Employees the signed-in user can see, for owner and member pickers. */
export function useTeam(enabled = true) {
  return useQuery({
    queryKey: ['employees', 'picker'],
    queryFn: () => http.get<Paginated<EmployeeDto>>('/employees?status=ACTIVE&pageSize=200').then((r) => r.items),
    enabled,
    staleTime: 60_000,
  });
}

export function useProjects(open = true) {
  return useQuery({
    queryKey: ['projects', 'list', open ? 'open' : 'all'],
    queryFn: () => http.get<ProjectSummaryDto[]>('/projects').then((ps) => (open ? ps.filter((p) => p.status !== 'COMPLETED' && p.status !== 'CANCELLED') : ps)),
    staleTime: 30_000,
  });
}

export function TaskTable({ tasks, showOwner = true, showProject = true, empty = 'No tasks here.' }: { tasks?: TaskDto[]; showOwner?: boolean; showProject?: boolean; empty?: string }) {
  const today = localToday();
  if (!tasks) return <p className="muted pad">Loading…</p>;
  if (!tasks.length) return <p className="muted pad">{empty}</p>;
  return (
    <table>
      <thead>
        <tr>
          <th>#</th><th>Task</th>{showOwner && <th>Owner</th>}<th>Priority</th><th>Status</th><th>Progress</th><th>Due</th><th>Last update</th>
        </tr>
      </thead>
      <tbody>
        {tasks.map((t) => (
          <tr key={t.id} className={t.status === 'CANCELLED' ? 'dim' : ''}>
            <td className="muted">{t.number}</td>
            <td>
              <Link to={`/tasks/${t.id}`}>{t.title}</Link>
              {showProject && t.project && <div className="small muted">{t.project.code} · {t.project.name}</div>}
            </td>
            {showOwner && <td>{t.owner.fullName}</td>}
            <td><PriorityPill priority={t.priority} /></td>
            <td><TaskStatusPill status={t.status} /></td>
            <td style={{ minWidth: 110 }}><Progress value={t.progress} /></td>
            <td className={t.overdue ? 'overdue' : ''}>{t.dueDate ? fmtDate(t.dueDate) : '—'}{t.overdue && <div className="small">Overdue</div>}</td>
            <td className="small">
              {t.updatedToday ? <span className="pill active">Today</span> : t.lastUpdateDate ? fmtDate(t.lastUpdateDate) : <span className="muted">None</span>}
              {!t.updatedToday && t.lastUpdateDate !== today && (t.status === 'IN_PROGRESS' || t.status === 'BLOCKED') && <div className="small warn">No update today</div>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Create a task, or edit one when `task` is given. */
export function TaskForm({ task, projectId, onDone, onCancel }: { task?: TaskDetailDto; projectId?: string; onDone: (t: TaskDetailDto) => void; onCancel?: () => void }) {
  const { user, can } = useAuth();
  const qc = useQueryClient();
  const assigner = can('tasks.assign');
  const team = useTeam(assigner);
  const projects = useProjects();
  const [title, setTitle] = useState(task?.title ?? '');
  const [description, setDescription] = useState(task?.description ?? '');
  const [ownerId, setOwnerId] = useState(task?.owner.id ?? user!.employeeId ?? '');
  const [project, setProject] = useState(task?.project?.id ?? projectId ?? '');
  const [milestoneId, setMilestoneId] = useState(task?.milestone?.id ?? '');
  const [priority, setPriority] = useState<TaskPriority>(task?.priority ?? 'MEDIUM');
  const [startDate, setStartDate] = useState(task?.startDate ?? '');
  const [dueDate, setDueDate] = useState(task?.dueDate ?? '');
  const milestones = useQuery({
    queryKey: ['projects', project],
    queryFn: () => http.get<ProjectDto>(`/projects/${project}`),
    enabled: !!project,
  });

  const save = useMutation({
    mutationFn: () => {
      const body = {
        title, description: description || null, ownerId: ownerId || undefined, priority,
        projectId: project || null, milestoneId: milestoneId || null, startDate: startDate || null, dueDate: dueDate || null,
      };
      return task ? http.patch<TaskDetailDto>(`/tasks/${task.id}`, body) : http.post<TaskDetailDto>('/tasks', body);
    },
    onSuccess: (t) => {
      qc.invalidateQueries({ queryKey: ['tasks'] });
      qc.invalidateQueries({ queryKey: ['projects'] });
      onDone(t);
    },
  });

  const owners = team.data ?? [];
  return (
    <form className="card" onSubmit={(e: FormEvent) => { e.preventDefault(); save.mutate(); }}>
      <h3>{task ? 'Edit task' : 'New task'}</h3>
      <label>Title<input value={title} onChange={(e) => setTitle(e.target.value)} required minLength={2} maxLength={200} /></label>
      <label>Description<textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} /></label>
      <div className="form-grid">
        <label>Owner
          {assigner ? (
            <select value={ownerId} onChange={(e) => setOwnerId(e.target.value)} required>
              {user!.employeeId && !owners.some((o) => o.id === user!.employeeId) && <option value={user!.employeeId}>Me</option>}
              {owners.map((o) => <option key={o.id} value={o.id}>{o.id === user!.employeeId ? `Me (${o.fullName})` : `${o.fullName} · ${o.employeeCode}`}</option>)}
            </select>
          ) : <input value="Me" disabled />}
        </label>
        <label>Priority
          <select value={priority} onChange={(e) => setPriority(e.target.value as TaskPriority)}>
            {TASK_PRIORITIES.map((p) => <option key={p} value={p}>{priorityLabel(p)}</option>)}
          </select>
        </label>
        <label>Project
          <select value={project} onChange={(e) => { setProject(e.target.value); setMilestoneId(''); }}>
            <option value="">No project</option>
            {projects.data?.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
          </select>
        </label>
        <label>Milestone
          <select value={milestoneId} onChange={(e) => setMilestoneId(e.target.value)} disabled={!project}>
            <option value="">None</option>
            {milestones.data?.milestones.filter((m) => !m.completedAt || m.id === milestoneId).map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}
          </select>
        </label>
        <label>Start date<input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} /></label>
        <label>Due date<input type="date" value={dueDate} min={startDate || undefined} onChange={(e) => setDueDate(e.target.value)} /></label>
      </div>
      {save.error && <div className="error">{(save.error as Error).message}</div>}
      <div className="row">
        <button className="btn" disabled={save.isPending}>{task ? 'Save changes' : 'Create task'}</button>
        {onCancel && <button type="button" className="btn ghost" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}
