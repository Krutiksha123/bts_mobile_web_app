import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { OWNER_TASK_STATUSES, TASK_STATUSES, TASK_STATUS_LABELS, type TaskDetailDto, type TaskStatus } from '@bts/shared';
import { downloadFile, http } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { fmtDate } from '../components/common';
import { PriorityPill, Progress, TaskForm, TaskStatusPill, localToday } from '../components/work';
import { UpdateCard } from './TasksPage';

export function TaskDetailPage() {
  const { id } = useParams();
  const qc = useQueryClient();
  const task = useQuery({ queryKey: ['tasks', 'detail', id], queryFn: () => http.get<TaskDetailDto>(`/tasks/${id}`) });
  const [editing, setEditing] = useState(false);
  const set = (t: TaskDetailDto) => {
    qc.setQueryData(['tasks', 'detail', id], t);
    qc.invalidateQueries({ queryKey: ['tasks', 'list'] });
    qc.invalidateQueries({ queryKey: ['tasks', 'summary'] });
  };

  if (task.isLoading) return <p className="muted">Loading…</p>;
  if (task.error || !task.data) return <div className="error">{(task.error as Error)?.message ?? 'Task not found'}</div>;
  const t = task.data;

  return (
    <>
      <p><Link to="/tasks">← Tasks</Link></p>
      <div className="page-head">
        <div>
          <h1>#{t.number} {t.title}</h1>
          <div className="row wrap">
            <TaskStatusPill status={t.status} /><PriorityPill priority={t.priority} />
            {t.overdue && <span className="pill inactive">Overdue</span>}
          </div>
        </div>
        {t.canEdit && !editing && <button className="btn ghost" onClick={() => setEditing(true)}>Edit</button>}
      </div>

      {editing && <TaskForm task={t} onDone={(n) => { set(n); setEditing(false); }} onCancel={() => setEditing(false)} />}

      <div className="grid2">
        <div className="card">
          <div className="field"><span>Owner</span><b>{t.owner.fullName}</b></div>
          <div className="field"><span>Assigned by</span><span>{t.createdBy?.fullName ?? '—'}</span></div>
          <div className="field"><span>Project</span><span>{t.project ? <Link to={`/projects/${t.project.id}`}>{t.project.code} · {t.project.name}</Link> : '—'}</span></div>
          <div className="field"><span>Milestone</span><span>{t.milestone?.title ?? '—'}</span></div>
          <div className="field"><span>Start</span><span>{t.startDate ? fmtDate(t.startDate) : '—'}</span></div>
          <div className="field"><span>Due</span><span className={t.overdue ? 'overdue' : ''}>{t.dueDate ? fmtDate(t.dueDate) : '—'}</span></div>
          <div className="field"><span>Progress</span><Progress value={t.progress} /></div>
          {t.completedAt && <div className="field"><span>Completed</span><span>{new Date(t.completedAt).toLocaleString()}</span></div>}
          {t.description && <p className="prewrap">{t.description}</p>}
        </div>
        {(t.canUpdate || t.canEdit) && <StatusCard t={t} onSaved={set} />}
      </div>

      {t.canUpdate && t.status !== 'CANCELLED' && <DailyUpdateForm t={t} onSaved={set} />}

      <div className="card">
        <h3>Daily updates</h3>
        {!t.updates.length && <p className="muted">No updates yet.</p>}
        <ul className="plain">{t.updates.map((u) => <UpdateCard key={u.id} u={u} canReview={t.canEdit} showTask={false} />)}</ul>
      </div>

      <div className="grid2">
        <Comments t={t} onSaved={set} />
        <Attachments t={t} onSaved={set} />
      </div>
    </>
  );
}

function StatusCard({ t, onSaved }: { t: TaskDetailDto; onSaved: (t: TaskDetailDto) => void }) {
  const options = t.canEdit ? [...TASK_STATUSES] : OWNER_TASK_STATUSES;
  const [status, setStatus] = useState<TaskStatus>(t.status);
  const [note, setNote] = useState('');
  const save = useMutation({
    mutationFn: () => http.patch<TaskDetailDto>(`/tasks/${t.id}/status`, { status, note: note || undefined }),
    onSuccess: (n) => { setNote(''); onSaved(n); },
  });
  return (
    <form className="card" onSubmit={(e: FormEvent) => { e.preventDefault(); save.mutate(); }}>
      <h3>Change status</h3>
      <label>Status
        <select value={status} onChange={(e) => setStatus(e.target.value as TaskStatus)}>
          {options.map((s) => <option key={s} value={s}>{TASK_STATUS_LABELS[s]}</option>)}
        </select>
      </label>
      <label>Note (optional, saved as a comment)<textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      {save.error && <div className="error">{(save.error as Error).message}</div>}
      <button className="btn" disabled={save.isPending || (status === t.status && !note.trim())}>Save</button>
    </form>
  );
}

function DailyUpdateForm({ t, onSaved }: { t: TaskDetailDto; onSaved: (t: TaskDetailDto) => void }) {
  const todays = t.updates.find((u) => u.date === localToday());
  const [workDone, setWorkDone] = useState(todays?.workDone ?? '');
  const [nextSteps, setNextSteps] = useState(todays?.nextSteps ?? '');
  const [blockers, setBlockers] = useState(todays?.blockers ?? '');
  const [status, setStatus] = useState<TaskStatus>(todays?.status ?? (t.status === 'NOT_STARTED' ? 'IN_PROGRESS' : t.status));
  const [progress, setProgress] = useState(String(todays?.progress ?? t.progress));
  const [hours, setHours] = useState(todays?.hoursSpent?.toString() ?? '');
  const [link, setLink] = useState(todays?.link ?? '');
  const [saved, setSaved] = useState(false);
  const save = useMutation({
    mutationFn: () => http.post<TaskDetailDto>(`/tasks/${t.id}/updates`, {
      workDone, nextSteps: nextSteps || null, blockers: blockers || null, status,
      progress: progress === '' ? undefined : Number(progress), hoursSpent: hours === '' ? null : Number(hours), link: link || null,
    }),
    onSuccess: (n) => { setSaved(true); onSaved(n); },
  });
  return (
    <form className="card" onSubmit={(e: FormEvent) => { e.preventDefault(); setSaved(false); save.mutate(); }}>
      <h3>{todays ? "Edit today's update" : "Today's update"}</h3>
      <label>Work done today<textarea rows={2} value={workDone} onChange={(e) => setWorkDone(e.target.value)} required minLength={3} /></label>
      <div className="form-grid">
        <label>Next steps<textarea rows={2} value={nextSteps} onChange={(e) => setNextSteps(e.target.value)} /></label>
        <label>Blockers<textarea rows={2} value={blockers} onChange={(e) => setBlockers(e.target.value)} /></label>
      </div>
      <div className="form-grid tight">
        <label>Status
          <select value={status} onChange={(e) => setStatus(e.target.value as TaskStatus)}>
            {OWNER_TASK_STATUSES.map((s) => <option key={s} value={s}>{TASK_STATUS_LABELS[s]}</option>)}
          </select>
        </label>
        <label>Progress %<input type="number" min={0} max={100} value={status === 'COMPLETED' ? '100' : progress} disabled={status === 'COMPLETED'} onChange={(e) => setProgress(e.target.value)} /></label>
        <label>Hours spent<input type="number" min={0} max={24} step={0.5} value={hours} onChange={(e) => setHours(e.target.value)} /></label>
        <label>Link (optional)<input type="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://" /></label>
      </div>
      {save.error && <div className="error">{(save.error as Error).message}</div>}
      {saved && <div className="success">Update saved.</div>}
      <button className="btn" disabled={save.isPending}>{todays ? 'Save changes' : 'Post update'}</button>
    </form>
  );
}

function Comments({ t, onSaved }: { t: TaskDetailDto; onSaved: (t: TaskDetailDto) => void }) {
  const [body, setBody] = useState('');
  const add = useMutation({
    mutationFn: () => http.post<TaskDetailDto>(`/tasks/${t.id}/comments`, { body }),
    onSuccess: (n) => { setBody(''); onSaved(n); },
  });
  return (
    <div className="card">
      <h3>Comments</h3>
      {!t.comments.length && <p className="muted">No comments yet.</p>}
      <ul className="plain">
        {t.comments.map((c) => (
          <li key={c.id} className="request">
            <div className="small muted">{c.author} · {new Date(c.createdAt).toLocaleString()}</div>
            <div className="prewrap">{c.body}</div>
          </li>
        ))}
      </ul>
      <form className="inline-form" onSubmit={(e: FormEvent) => { e.preventDefault(); add.mutate(); }}>
        <textarea rows={2} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write a comment" required />
        {add.error && <div className="error">{(add.error as Error).message}</div>}
        <button className="btn small" disabled={add.isPending || !body.trim()}>Comment</button>
      </form>
    </div>
  );
}

function Attachments({ t, onSaved }: { t: TaskDetailDto; onSaved: (t: TaskDetailDto) => void }) {
  const { user } = useAuth();
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [err, setErr] = useState('');
  const upload = useMutation({
    mutationFn: (f: File) => {
      const form = new FormData();
      form.append('file', f);
      return http.upload<TaskDetailDto>(`/tasks/${t.id}/attachments`, form);
    },
    onSuccess: (n) => { if (fileRef.current) fileRef.current.value = ''; onSaved(n); },
  });
  const addLink = useMutation({
    mutationFn: () => http.post<TaskDetailDto>(`/tasks/${t.id}/links`, { name, url }),
    onSuccess: (n) => { setName(''); setUrl(''); onSaved(n); },
  });
  const remove = useMutation({
    mutationFn: (id: string) => http.del<TaskDetailDto>(`/attachments/${id}`),
    onSuccess: onSaved,
  });
  const error = err || ((upload.error || addLink.error || remove.error) as Error | null)?.message;
  return (
    <div className="card">
      <h3>Files and links</h3>
      {!t.attachments.length && <p className="muted">Nothing attached.</p>}
      <ul className="plain">
        {t.attachments.map((a) => (
          <li key={a.id} className="row between">
            <span>
              {a.isFile ? (
                <button className="link" onClick={() => downloadFile(`/attachments/${a.id}/download`, a.name).catch((e) => setErr(e.message))}>{a.name}</button>
              ) : (
                <a href={a.url!} target="_blank" rel="noreferrer noopener">{a.name}</a>
              )}
              <span className="small muted"> · {a.uploadedBy}{a.sizeBytes ? ` · ${Math.max(1, Math.round(a.sizeBytes / 1024))} KB` : ''}</span>
            </span>
            {(t.canEdit || a.uploadedBy === user!.fullName) && (
              <button className="btn ghost small" onClick={() => window.confirm(`Remove ${a.name}?`) && remove.mutate(a.id)}>Remove</button>
            )}
          </li>
        ))}
      </ul>
      <div className="inline-form">
        <label>Upload a file (up to 10 MB)
          <input ref={fileRef} type="file" onChange={(e) => {
            setErr('');
            const f = e.target.files?.[0];
            if (!f) return;
            if (f.size > 10 * 1024 * 1024) { setErr('Files can be up to 10 MB.'); e.target.value = ''; return; }
            upload.mutate(f);
          }} />
        </label>
        <form className="row wrap" onSubmit={(e: FormEvent) => { e.preventDefault(); addLink.mutate(); }}>
          <input placeholder="Link name" value={name} onChange={(e) => setName(e.target.value)} required />
          <input type="url" placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} required />
          <button className="btn small" disabled={addLink.isPending}>Add link</button>
        </form>
        {upload.isPending && <p className="muted small">Uploading…</p>}
        {error && <div className="error">{error}</div>}
      </div>
    </div>
  );
}
