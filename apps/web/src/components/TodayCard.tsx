import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { WORK_MODES, type AttendanceDay, type TodayAttendance, type WorkMode } from '@bts/shared';
import { http } from '../api/client';
import { DayPill, fmtMinutes } from './common';

/** Check-in / check-out card used on the dashboard and the attendance page. */
export function TodayCard() {
  const qc = useQueryClient();
  const today = useQuery({ queryKey: ['attendance', 'today'], queryFn: () => http.get<TodayAttendance>('/attendance/today') });
  const [mode, setMode] = useState<WorkMode | ''>('');
  const refresh = () => qc.invalidateQueries({ queryKey: ['attendance'] });
  const checkIn = useMutation({ mutationFn: () => http.post<AttendanceDay>('/attendance/check-in', mode ? { workMode: mode } : {}), onSuccess: refresh });
  const checkOut = useMutation({ mutationFn: () => http.post<AttendanceDay>('/attendance/check-out'), onSuccess: refresh });

  if (today.isLoading) return <div className="card muted">Loading today's attendance…</div>;
  if (today.error) return <div className="card error">{(today.error as Error).message}</div>;
  const t = today.data!;
  const r = t.record;
  const err = checkIn.error || checkOut.error;
  const modes = WORK_MODES.filter((m) => m !== 'REMOTE' || t.allowWorkFromHome);

  return (
    <div className="card today">
      <div>
        <h3>Today · {new Date(`${t.date}T00:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })}</h3>
        <div className="row wrap">
          {r && <DayPill status={r.status} late={r.isLate} />}
          {t.holidayName && <span className="muted">{t.holidayName}</span>}
        </div>
        <div className="today-times">
          <div><span>Check in</span><b>{r?.checkIn ?? '—'}</b></div>
          <div><span>Check out</span><b>{r?.checkOut ?? '—'}</b></div>
          <div><span>Worked</span><b>{fmtMinutes(r?.workedMinutes ?? null)}</b></div>
        </div>
        <small className="muted">Shift {t.shift.start}–{t.shift.end}, {t.shift.graceMinutes} min grace</small>
      </div>
      <div className="today-actions">
        {t.onLeave ? (
          <span className="muted">You are on leave today.</span>
        ) : !r?.checkIn ? (
          <>
            <select value={mode} onChange={(e) => setMode(e.target.value as WorkMode)} aria-label="Work mode">
              <option value="">Usual work mode</option>
              {modes.map((m) => <option key={m} value={m}>{m === 'REMOTE' ? 'Work from home' : m[0] + m.slice(1).toLowerCase()}</option>)}
            </select>
            <button className="btn" disabled={checkIn.isPending} onClick={() => checkIn.mutate()}>Check in</button>
          </>
        ) : !r.checkOut ? (
          <button className="btn" disabled={checkOut.isPending} onClick={() => checkOut.mutate()}>Check out</button>
        ) : (
          <span className="muted">Done for today.</span>
        )}
        {err && <div className="error">{(err as Error).message}</div>}
      </div>
    </div>
  );
}
