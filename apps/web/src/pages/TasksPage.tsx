import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { TASK_STATUSES, TASK_STATUS_LABELS, type DailyUpdateDto, type TaskDto, type TaskSummaryDto } from '@bts/shared';
import { http } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { fmtDate, useTabs } from '../components/common';
import { TaskForm, TaskStatusPill, TaskTable, useProjects } from '../components/work';

type View = 'mine' | 'assigned' | 'team';

export function TasksPage() {
  const { can, user } = useAuth();
  const assigner = can('tasks.assign');
  const tabs = useTabs([
    { id: 'mine', label: 'My tasks', show: !!user!.employeeId },
    { id: 'assigned', label: 'Assigned by me', show: assigner },
    { id: 'team', label: 'Team tasks', show: user!.scope !== 'SELF' },
    { id: 'review', label: 'Daily updates to review', show: assigner },
    { id: 'history', label: 'My daily updates', show: !!user!.employeeId },
  ]);
  const [creating, setCreating] = useState(false);
  const nav = useNavigate();
  const view = (['mine', 'assigned', 'team'].includes(tabs.current) ? tabs.current : null) as View | null;

  return (
    <>
      <div className="page-head">
        <h1>Tasks</h1>
        {user!.employeeId && !creating && <button className="btn" onClick={() => setCreating(true)}>New task</button>}
      </div>
      {creating && <TaskForm onDone={(t) => nav(`/tasks/${t.id}`)} onCancel={() => setCreating(false)} />}
      <Summary view={tabs.current === 'team' ? 'team' : 'mine'} />
      {tabs.bar}
      {view && <TaskList view={view} />}
      {tabs.current === 'review' && <ReviewQueue />}
      {tabs.current === 'history' && <MyUpdates />}
    </>
  );
}

function Summary({ view }: { view: 'mine' | 'team' }) {
  const { can } = useAuth();
  const s = useQuery({ queryKey: ['tasks', 'summary', view], queryFn: () => http.get<TaskSummaryDto>(`/tasks/summary?view=${view}`) });
  const d = s.data;
  return (
    <div className="stats">
      <div className="stat"><span>{view === 'team' ? 'Team open tasks' : 'My open tasks'}</span><b>{d ? d.notStarted + d.inProgress + d.blocked + d.submitted : '—'}</b>
        <small className="muted">{d ? `${d.inProgress} in progress · ${d.submitted} submitted` : ''}</small></div>
      <div className="stat"><span>Overdue</span><b className={d?.overdue ? 'warn' : ''}>{d?.overdue ?? '—'}</b></div>
      <div className="stat"><span>Blocked</span><b>{d?.blocked ?? '—'}</b></div>
      <div className="stat"><span>No update today</span><b>{d?.noUpdateToday ?? '—'}</b><small className="muted">in progress or blocked</small></div>
      {can('tasks.assign') && <div className="stat"><span>Updates to review</span><b>{d?.updatesToReview ?? '—'}</b></div>}
    </div>
  );
}

function TaskList({ view }: { view: View }) {
  const [status, setStatus] = useState('open');
  const [projectId, setProjectId] = useState('');
  const [overdue, setOverdue] = useState(false);
  const [q, setQ] = useState('');
  const projects = useProjects(false);
  const params = new URLSearchParams({ view });
  if (status) params.set('status', status);
  if (projectId) params.set('projectId', projectId);
  if (overdue) params.set('overdue', 'true');
  if (q.trim()) params.set('q', q.trim());
  const list = useQuery({ queryKey: ['tasks', 'list', params.toString()], queryFn: () => http.get<TaskDto[]>(`/tasks?${params}`) });

  return (
    <>
      <div className="filters">
        <input placeholder="Search title or task number" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="open">Open</option>
          <option value="">All statuses</option>
          {TASK_STATUSES.map((s) => <option key={s} value={s}>{TASK_STATUS_LABELS[s]}</option>)}
        </select>
        <select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
          <option value="">All projects</option>
          {projects.data?.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
        </select>
        <label className="check"><input type="checkbox" checked={overdue} onChange={(e) => setOverdue(e.target.checked)} /> Overdue only</label>
      </div>
      <div className="card flush">
        <TaskTable tasks={list.data} showOwner={view !== 'mine'} empty={view === 'mine' ? 'No tasks for you here.' : 'No tasks match.'} />
      </div>
    </>
  );
}

export function UpdateCard({ u, canReview, showTask = true }: { u: DailyUpdateDto; canReview: boolean; showTask?: boolean }) {
  const qc = useQueryClient();
  const [clarifying, setClarifying] = useState(false);
  const [note, setNote] = useState('');
  const review = useMutation({
    mutationFn: (decision: 'ACCEPT' | 'CLARIFY') => http.patch(`/daily-updates/${u.id}/review`, { decision, note: note || undefined }),
    onSuccess: () => { setClarifying(false); setNote(''); qc.invalidateQueries({ queryKey: ['tasks'] }); qc.invalidateQueries({ queryKey: ['daily-updates'] }); },
  });
  return (
    <li className="request">
      <div className="row between" style={{ width: '100%' }}>
        <strong>
          {showTask ? <Link to={`/tasks/${u.task.id}`}>#{u.task.number} {u.task.title}</Link> : fmtDate(u.date)}
        </strong>
        <span className="row tight">
          <TaskStatusPill status={u.status} />
          {u.progress !== null && <span className="pill muted">{u.progress}%</span>}
          <span className={`pill ${u.review === 'ACCEPTED' ? 'active' : u.review === 'CLARIFICATION' ? 'pending' : 'muted'}`}>
            {u.review === 'PENDING' ? 'Not reviewed' : u.review === 'ACCEPTED' ? 'Accepted' : 'Clarification asked'}
          </span>
        </span>
      </div>
      <div className="small muted">{showTask ? `${u.employee.fullName} · ${fmtDate(u.date)}` : u.employee.fullName}{u.hoursSpent !== null ? ` · ${u.hoursSpent} h` : ''}</div>
      <div className="small"><b>Done:</b> {u.workDone}</div>
      {u.nextSteps && <div className="small"><b>Next:</b> {u.nextSteps}</div>}
      {u.blockers && <div className="small warn"><b>Blocker:</b> {u.blockers}</div>}
      {u.link && <div className="small"><a href={u.link} target="_blank" rel="noreferrer noopener">{u.link}</a></div>}
      {u.reviewNote && <div className="small"><b>Reviewer:</b> {u.reviewNote}</div>}
      {canReview && (
        <div className="row wrap">
          {u.review !== 'ACCEPTED' && <button className="btn small" disabled={review.isPending} onClick={() => review.mutate('ACCEPT')}>Accept</button>}
          {!clarifying && <button className="btn ghost small" onClick={() => setClarifying(true)}>Ask to clarify</button>}
          {clarifying && (
            <>
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="What needs clarifying?" autoFocus />
              <button className="btn small" disabled={!note.trim() || review.isPending} onClick={() => review.mutate('CLARIFY')}>Send</button>
              <button className="btn ghost small" onClick={() => setClarifying(false)}>Cancel</button>
            </>
          )}
        </div>
      )}
      {review.error && <div className="error">{(review.error as Error).message}</div>}
    </li>
  );
}

function ReviewQueue() {
  const [review, setReview] = useState('PENDING');
  const list = useQuery({
    queryKey: ['daily-updates', 'review', review],
    queryFn: () => http.get<DailyUpdateDto[]>(`/daily-updates?view=review${review ? `&review=${review}` : ''}`),
  });
  return (
    <div className="card">
      <div className="row between">
        <h3>Daily updates from your team (last 14 days)</h3>
        <select value={review} onChange={(e) => setReview(e.target.value)}>
          <option value="PENDING">Not reviewed</option>
          <option value="CLARIFICATION">Clarification asked</option>
          <option value="ACCEPTED">Accepted</option>
          <option value="">All</option>
        </select>
      </div>
      {list.data && !list.data.length && <p className="muted">Nothing here.</p>}
      <ul className="plain">{list.data?.map((u) => <UpdateCard key={u.id} u={u} canReview />)}</ul>
    </div>
  );
}

function MyUpdates() {
  const list = useQuery({ queryKey: ['daily-updates', 'mine'], queryFn: () => http.get<DailyUpdateDto[]>('/daily-updates?view=mine') });
  return (
    <div className="card">
      <h3>My daily updates (last 14 days)</h3>
      {list.data && !list.data.length && <p className="muted">You haven't posted any updates yet. Open one of your tasks to post today's update.</p>}
      <ul className="plain">{list.data?.map((u) => <UpdateCard key={u.id} u={u} canReview={false} />)}</ul>
    </div>
  );
}
