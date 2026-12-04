import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { RATING_LABELS, REVIEW_STATUS_LABELS, TASK_STATUS_LABELS, type MeasuredSummary, type ReviewDto, type TaskStatus } from '@bts/shared';
import { http } from '../api/client';
import { fmtDate } from '../components/common';
import { Progress } from '../components/work';

export function ReviewPage() {
  const { id } = useParams();
  const qc = useQueryClient();
  const nav = useNavigate();
  const review = useQuery({ queryKey: ['reviews', 'detail', id], queryFn: () => http.get<ReviewDto>(`/reviews/${id}`) });
  const set = (r: ReviewDto) => { qc.setQueryData(['reviews', 'detail', id], r); qc.invalidateQueries({ queryKey: ['reviews', 'mine'] }); qc.invalidateQueries({ queryKey: ['reviews', 'team'] }); };
  const share = useMutation({ mutationFn: () => http.post<ReviewDto>(`/reviews/${id}/share`), onSuccess: set });
  const remove = useMutation({ mutationFn: () => http.del(`/reviews/${id}`), onSuccess: () => { qc.invalidateQueries({ queryKey: ['reviews'] }); nav('/kpi?tab=reviews'); } });

  if (review.isLoading) return <p className="muted">Loading…</p>;
  if (review.error || !review.data) return <div className="error">{(review.error as Error)?.message ?? 'Review not found'}</div>;
  const r = review.data;
  const err = (share.error || remove.error) as Error | null;

  return (
    <>
      <p><Link to="/kpi?tab=reviews">← Performance reviews</Link></p>
      <div className="page-head">
        <div>
          <h1>{r.employee.fullName}: {r.periodLabel} review</h1>
          <div className="row wrap">
            <span className={`pill ${r.status === 'DRAFT' ? 'pending' : r.status === 'SHARED' ? 'info' : 'active'}`}>{REVIEW_STATUS_LABELS[r.status]}</span>
            <span className="muted small">{fmtDate(r.periodStart)} – {fmtDate(r.periodEnd)}{r.reviewer ? ` · Reviewer: ${r.reviewer.fullName}` : ''}{r.dueDate ? ` · Due ${fmtDate(r.dueDate)}` : ''}</span>
          </div>
        </div>
        {r.canEdit && (
          <div className="row">
            <button className="btn" disabled={share.isPending} onClick={() => window.confirm(`Share this review with ${r.employee.fullName}? You can't edit it after sharing.`) && share.mutate()}>Share with employee</button>
            <button className="btn ghost" onClick={() => window.confirm('Delete this draft review?') && remove.mutate()}>Delete draft</button>
          </div>
        )}
      </div>
      {err && <div className="error">{err.message}</div>}

      {r.measured && <Measured m={r.measured} frozen={r.status !== 'DRAFT'} />}

      <div className="grid2">
        {r.canEdit ? <AssessmentForm r={r} onSaved={set} /> : <Assessment r={r} />}
        <SelfAssessment r={r} onSaved={set} />
      </div>
      {r.isMine && r.status === 'SHARED' && <Acknowledge r={r} onSaved={set} />}
      {r.acknowledgedAt && (
        <div className="card">
          <h3>Employee acknowledgement</h3>
          <p className="small muted">Acknowledged {new Date(r.acknowledgedAt).toLocaleString()}</p>
          {r.employeeNote && <p className="prewrap">{r.employeeNote}</p>}
        </div>
      )}
    </>
  );
}

function Measured({ m, frozen }: { m: MeasuredSummary; frozen: boolean }) {
  const t = m.tasks;
  return (
    <div className="card">
      <div className="row between">
        <h3>Measured from records</h3>
        <span className="small muted">{frozen ? `Snapshot taken ${new Date(m.generatedAt).toLocaleString()}` : 'Live, frozen when the review is shared'}</span>
      </div>
      <p className="small muted">These numbers come straight from KPIs, tasks, daily updates and approved achievements. They are separate from the manager's assessment below.</p>
      <div className="stats">
        <div className="stat"><span>Weighted KPI score</span><b>{m.kpiScore === null ? '—' : `${m.kpiScore}%`}</b></div>
        <div className="stat"><span>Tasks completed</span><b>{t.completed}</b><small className="muted">{t.completedOnTime} on time</small></div>
        <div className="stat"><span>Open overdue tasks</span><b className={t.overdueOpen ? 'warn' : ''}>{t.overdueOpen}</b></div>
        <div className="stat"><span>Daily updates</span><b>{t.updatesPosted}</b><small className="muted">{t.updatesAccepted} accepted · {t.hoursLogged} h logged</small></div>
      </div>
      {!!m.kpis.length && (
        <table>
          <thead><tr><th>KPI</th><th className="num">Target</th><th className="num">Achieved</th><th>Progress</th><th className="num">Weight</th></tr></thead>
          <tbody>
            {m.kpis.map((k) => (
              <tr key={k.id}>
                <td><Link to={`/kpi/${k.id}`}>{k.title}</Link></td>
                <td className="num">{k.target}{k.unit ? ` ${k.unit}` : ''}</td>
                <td className="num">{k.actual ?? '—'}{k.actual !== null && k.unit ? ` ${k.unit}` : ''}</td>
                <td style={{ minWidth: 130 }}><Progress value={k.percent === null ? null : Math.min(100, k.percent)} label={k.percent === null ? 'No data' : `${k.percent}%`} /></td>
                <td className="num">{k.weightage}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="row wrap" style={{ marginTop: 12 }}>
        {Object.entries(t.byStatus).map(([s, n]) => <span key={s} className="chip">{TASK_STATUS_LABELS[s as TaskStatus]}: {n}</span>)}
      </div>
      {!!m.projects.length && <p className="small"><b>Projects contributed to:</b> {m.projects.map((p) => `${p.code} (${p.tasksCompleted} task${p.tasksCompleted === 1 ? '' : 's'})`).join(', ')}</p>}
      {!!m.achievements.length && <p className="small"><b>Achievements:</b> {m.achievements.map((a) => a.title).join(', ')}</p>}
    </div>
  );
}

function Assessment({ r }: { r: ReviewDto }) {
  if (r.status === 'DRAFT') {
    return <div className="card"><h3>Manager's assessment</h3><p className="muted">Your manager is still writing this review. You'll be notified when it's shared.</p></div>;
  }
  return (
    <div className="card">
      <h3>Manager's assessment</h3>
      {r.rating && <div className="field"><span>Rating</span><b>{r.rating} / 5 · {RATING_LABELS[r.rating]}</b></div>}
      {r.strengths && <><h4>Strengths</h4><p className="prewrap">{r.strengths}</p></>}
      {r.improvements && <><h4>Areas to improve</h4><p className="prewrap">{r.improvements}</p></>}
      {r.feedback && <><h4>Feedback</h4><p className="prewrap">{r.feedback}</p></>}
      {r.privateNotes && <><h4>Private notes (managers only)</h4><p className="prewrap muted">{r.privateNotes}</p></>}
    </div>
  );
}

function AssessmentForm({ r, onSaved }: { r: ReviewDto; onSaved: (r: ReviewDto) => void }) {
  const [rating, setRating] = useState(r.rating?.toString() ?? '');
  const [strengths, setStrengths] = useState(r.strengths ?? '');
  const [improvements, setImprovements] = useState(r.improvements ?? '');
  const [feedback, setFeedback] = useState(r.feedback ?? '');
  const [privateNotes, setPrivate] = useState(r.privateNotes ?? '');
  const [saved, setSaved] = useState(false);
  const save = useMutation({
    mutationFn: () => http.patch<ReviewDto>(`/reviews/${r.id}`, {
      rating: rating ? Number(rating) : null, strengths: strengths || null, improvements: improvements || null, feedback: feedback || null, privateNotes: privateNotes || null,
    }),
    onSuccess: (n) => { setSaved(true); onSaved(n); },
  });
  return (
    <form className="card" onSubmit={(e: FormEvent) => { e.preventDefault(); setSaved(false); save.mutate(); }}>
      <h3>Manager's assessment</h3>
      <label>Rating
        <select value={rating} onChange={(e) => setRating(e.target.value)}>
          <option value="">Not rated yet</option>
          {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} · {RATING_LABELS[n]}</option>)}
        </select>
      </label>
      <label>Strengths<textarea rows={3} value={strengths} onChange={(e) => setStrengths(e.target.value)} /></label>
      <label>Areas to improve<textarea rows={3} value={improvements} onChange={(e) => setImprovements(e.target.value)} /></label>
      <label>Feedback for the employee<textarea rows={4} value={feedback} onChange={(e) => setFeedback(e.target.value)} /></label>
      <label>Private notes (never shown to the employee)<textarea rows={2} value={privateNotes} onChange={(e) => setPrivate(e.target.value)} /></label>
      {save.error && <div className="error">{(save.error as Error).message}</div>}
      {saved && <div className="success">Draft saved. The employee can't see it until you share.</div>}
      <button className="btn" disabled={save.isPending}>Save draft</button>
    </form>
  );
}

function SelfAssessment({ r, onSaved }: { r: ReviewDto; onSaved: (r: ReviewDto) => void }) {
  const [text, setText] = useState(r.selfAssessment ?? '');
  const save = useMutation({ mutationFn: () => http.post<ReviewDto>(`/reviews/${r.id}/self-assessment`, { selfAssessment: text }), onSuccess: onSaved });
  if (r.isMine && r.status === 'DRAFT') {
    return (
      <form className="card" onSubmit={(e: FormEvent) => { e.preventDefault(); save.mutate(); }}>
        <h3>My self-assessment</h3>
        <p className="small muted">What went well, what was hard, and what you'd like to work on. Your manager sees this.</p>
        <textarea rows={8} value={text} onChange={(e) => setText(e.target.value)} required minLength={3} />
        {save.error && <div className="error">{(save.error as Error).message}</div>}
        {save.isSuccess && <div className="success">Saved.</div>}
        <button className="btn" disabled={save.isPending}>Save</button>
      </form>
    );
  }
  return (
    <div className="card">
      <h3>Self-assessment</h3>
      {r.selfAssessment ? <p className="prewrap">{r.selfAssessment}</p> : <p className="muted">None added.</p>}
    </div>
  );
}

function Acknowledge({ r, onSaved }: { r: ReviewDto; onSaved: (r: ReviewDto) => void }) {
  const [note, setNote] = useState('');
  const ack = useMutation({ mutationFn: () => http.post<ReviewDto>(`/reviews/${r.id}/acknowledge`, { note: note || undefined }), onSuccess: onSaved });
  return (
    <form className="card" onSubmit={(e: FormEvent) => { e.preventDefault(); ack.mutate(); }}>
      <h3>Acknowledge this review</h3>
      <p className="small muted">Acknowledging means you have read it. You can add a response.</p>
      <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional response" />
      {ack.error && <div className="error">{(ack.error as Error).message}</div>}
      <button className="btn" disabled={ack.isPending}>Acknowledge</button>
    </form>
  );
}
