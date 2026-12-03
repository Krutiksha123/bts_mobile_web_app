import { useSearchParams } from 'react-router-dom';
import { DAY_STATUS_LABELS, type DayStatus, type RequestStatus } from '@bts/shared';

export function useTabs<T extends string>(tabs: { id: T; label: string; show?: boolean }[], param = 'tab') {
  const [sp, setSp] = useSearchParams();
  const visible = tabs.filter((t) => t.show !== false);
  const current = (visible.find((t) => t.id === sp.get(param)) ?? visible[0]).id;
  return {
    current,
    bar: (
      <div className="tabs" role="tablist">
        {visible.map((t) => (
          <button key={t.id} role="tab" aria-selected={t.id === current} className={t.id === current ? 'active' : ''}
            onClick={() => { const n = new URLSearchParams(sp); n.set(param, t.id); setSp(n, { replace: true }); }}>
            {t.label}
          </button>
        ))}
      </div>
    ),
  };
}

const DAY_TONE: Record<DayStatus, string> = {
  PRESENT: 'active', HALF_DAY: 'pending', SHORT: 'pending', WORKING: 'info', MISSED_CHECKOUT: 'pending',
  ON_LEAVE: 'leave', HALF_DAY_LEAVE: 'leave', ABSENT: 'inactive', NOT_MARKED: 'muted', HOLIDAY: 'muted', WEEK_OFF: 'muted', UPCOMING: 'muted',
};

export function DayPill({ status, late }: { status: DayStatus; late?: boolean }) {
  if (status === 'UPCOMING') return null;
  return (
    <>
      <span className={`pill ${DAY_TONE[status]}`}>{DAY_STATUS_LABELS[status]}</span>
      {late && <span className="pill pending">Late</span>}
    </>
  );
}

const REQ_TONE: Record<RequestStatus, string> = { PENDING: 'pending', APPROVED: 'active', REJECTED: 'inactive', CANCELLED: 'muted' };
export function StatusPill({ status }: { status: RequestStatus }) {
  return <span className={`pill ${REQ_TONE[status]}`}>{status[0] + status.slice(1).toLowerCase()}</span>;
}

export const fmtMinutes = (m: number | null) => (m === null ? '—' : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`);

export function fmtDate(d: string) {
  return new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export function fmtRange(start: string, end: string, halfDay?: boolean) {
  if (start === end) return `${fmtDate(start)}${halfDay ? ' (half day)' : ''}`;
  return `${fmtDate(start)} – ${fmtDate(end)}`;
}

export function shiftMonth(month: string, delta: number) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}

export function monthLabel(month: string) {
  return new Date(`${month}-01T00:00:00`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}
