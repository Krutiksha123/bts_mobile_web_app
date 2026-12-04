import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { ACHIEVEMENT_CATEGORIES, ACHIEVEMENT_CATEGORY_LABELS, type AchievementCategory, type AchievementDto } from '@bts/shared';
import { http } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { fmtDate, useTabs } from '../components/common';
import { localToday, useTeam } from '../components/work';

export function AchievementsPage() {
  const { can, user } = useAuth();
  const reviewer = can('achievements.review');
  const tabs = useTabs([
    { id: 'wall', label: 'Recognition wall' },
    { id: 'mine', label: 'My achievements', show: !!user!.employeeId },
    { id: 'review', label: 'To review', show: reviewer },
    { id: 'team', label: 'Team', show: user!.scope !== 'SELF' },
  ]);
  const [adding, setAdding] = useState(false);
  return (
    <>
      <div className="page-head">
        <h1>Achievements</h1>
        {user!.employeeId && !adding && <button className="btn" onClick={() => setAdding(true)}>Add achievement</button>}
      </div>
      {adding && <AddForm onDone={() => setAdding(false)} />}
      {tabs.bar}
      <List view={tabs.current} />
    </>
  );
}

function List({ view }: { view: string }) {
  const list = useQuery({ queryKey: ['achievements', view], queryFn: () => http.get<AchievementDto[]>(`/achievements?view=${view}`) });
  if (!list.data) return <p className="muted">Loading…</p>;
  if (!list.data.length) {
    return <p className="muted">{view === 'review' ? 'Nothing waiting for review.' : view === 'mine' ? 'You have not added any achievements yet.' : 'No achievements yet.'}</p>;
  }
  return <div className="achievements">{list.data.map((a) => <Card key={a.id} a={a} showStatus={view !== 'wall'} />)}</div>;
}

const STATUS_TONE = { PENDING: 'pending', APPROVED: 'active', REJECTED: 'inactive' } as const;

function Card({ a, showStatus }: { a: AchievementDto; showStatus: boolean }) {
  const qc = useQueryClient();
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');
  const decide = useMutation({
    mutationFn: (decision: 'APPROVE' | 'REJECT') => http.post(`/achievements/${a.id}/decision`, { decision, note: note || undefined }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['achievements'] }),
  });
  const remove = useMutation({ mutationFn: () => http.del(`/achievements/${a.id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ['achievements'] }) });
  return (
    <div className="card achievement">
      <div className="row between">
        <span className="pill info">{ACHIEVEMENT_CATEGORY_LABELS[a.category]}</span>
        {showStatus && <span className={`pill ${STATUS_TONE[a.status]}`}>{a.status[0] + a.status.slice(1).toLowerCase()}</span>}
      </div>
      <h3 style={{ margin: '10px 0 4px' }}>{a.title}</h3>
      <div className="small muted">{a.employee.fullName}{a.employee.department ? ` · ${a.employee.department}` : ''} · {fmtDate(a.date)}</div>
      {a.description && <p className="prewrap small">{a.description}</p>}
      {a.evidenceLink && <a className="small" href={a.evidenceLink} target="_blank" rel="noreferrer noopener">Evidence</a>}
      {a.createdBy && a.createdBy.id !== a.employee.id && <div className="small muted">Recognised by {a.createdBy.fullName}</div>}
      {a.reviewNote && <div className="small"><b>Reviewer:</b> {a.reviewNote}</div>}
      {a.canReview && a.status === 'PENDING' && (
        <div className="row wrap" style={{ marginTop: 8 }}>
          {!rejecting && <button className="btn small" disabled={decide.isPending} onClick={() => decide.mutate('APPROVE')}>Approve</button>}
          {!rejecting && <button className="btn ghost small" onClick={() => setRejecting(true)}>Reject</button>}
          {rejecting && (
            <>
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Reason" autoFocus />
              <button className="btn danger small" disabled={!note.trim()} onClick={() => decide.mutate('REJECT')}>Confirm reject</button>
              <button className="btn ghost small" onClick={() => setRejecting(false)}>Cancel</button>
            </>
          )}
        </div>
      )}
      {a.canEdit && a.status === 'PENDING' && !a.canReview && (
        <button className="btn ghost small" style={{ marginTop: 8 }} onClick={() => window.confirm('Withdraw this achievement?') && remove.mutate()}>Withdraw</button>
      )}
      {(decide.error || remove.error) && <div className="error">{((decide.error || remove.error) as Error).message}</div>}
    </div>
  );
}

function AddForm({ onDone }: { onDone: () => void }) {
  const { can, user } = useAuth();
  const qc = useQueryClient();
  const reviewer = can('achievements.review');
  const team = useTeam(reviewer);
  const [employeeId, setEmployeeId] = useState(user!.employeeId ?? '');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<AchievementCategory>('OTHER');
  const [date, setDate] = useState(localToday());
  const [description, setDescription] = useState('');
  const [link, setLink] = useState('');
  const save = useMutation({
    mutationFn: () => http.post<AchievementDto>('/achievements', { employeeId, title, category, date, description: description || null, evidenceLink: link || null }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['achievements'] }); onDone(); },
  });
  const forSelf = employeeId === user!.employeeId;
  return (
    <form className="card" onSubmit={(e: FormEvent) => { e.preventDefault(); save.mutate(); }}>
      <h3>Add an achievement</h3>
      <div className="form-grid">
        {reviewer && (
          <label>For
            <select value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}>
              <option value={user!.employeeId ?? ''}>Myself</option>
              {team.data?.filter((m) => m.id !== user!.employeeId).map((m) => <option key={m.id} value={m.id}>{m.fullName}</option>)}
            </select>
          </label>
        )}
        <label>Title<input value={title} onChange={(e) => setTitle(e.target.value)} required minLength={3} /></label>
        <label>Category
          <select value={category} onChange={(e) => setCategory(e.target.value as AchievementCategory)}>
            {ACHIEVEMENT_CATEGORIES.map((c) => <option key={c} value={c}>{ACHIEVEMENT_CATEGORY_LABELS[c]}</option>)}
          </select>
        </label>
        <label>Date<input type="date" value={date} max={localToday()} onChange={(e) => setDate(e.target.value)} required /></label>
        <label>Evidence link (optional)<input type="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://" /></label>
      </div>
      <label>Description<textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} /></label>
      <p className="small muted">{forSelf ? 'Your manager reviews it before it appears on the recognition wall.' : 'It goes straight on the recognition wall and the employee is notified.'}</p>
      {save.error && <div className="error">{(save.error as Error).message}</div>}
      <div className="row">
        <button className="btn" disabled={save.isPending}>{forSelf ? 'Submit for review' : 'Add'}</button>
        <button type="button" className="btn ghost" onClick={onDone}>Cancel</button>
      </div>
    </form>
  );
}
