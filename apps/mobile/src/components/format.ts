import { DAY_STATUS_LABELS, type DayStatus, type RequestStatus } from '@bts/shared';
import { colors } from '../lib/theme';

export const fmtMinutes = (m: number | null) => (m === null ? '—' : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`);

export function fmtDate(d: string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) {
  return new Date(`${d}T00:00:00`).toLocaleDateString(undefined, opts);
}

export function fmtRange(start: string, end: string, halfDay?: boolean) {
  return start === end ? `${fmtDate(start)}${halfDay ? ' (half day)' : ''}` : `${fmtDate(start)} – ${fmtDate(end)}`;
}

export const DAY_COLORS: Partial<Record<DayStatus, string>> = {
  PRESENT: colors.ok, WORKING: colors.brand, HALF_DAY: colors.warn, SHORT: colors.warn, MISSED_CHECKOUT: colors.warn,
  ON_LEAVE: '#6b46c1', HALF_DAY_LEAVE: '#6b46c1', ABSENT: colors.danger,
};

export const dayLabel = (s: DayStatus) => DAY_STATUS_LABELS[s];

export const REQUEST_COLORS: Record<RequestStatus, string> = { PENDING: colors.warn, APPROVED: colors.ok, REJECTED: colors.danger, CANCELLED: colors.muted };

export const TASK_COLORS: Record<import('@bts/shared').TaskStatus, string> = {
  NOT_STARTED: colors.muted, IN_PROGRESS: colors.brand, BLOCKED: colors.danger, SUBMITTED: colors.warn, COMPLETED: colors.ok, CANCELLED: colors.muted,
};
export const PRIORITY_COLORS: Record<import('@bts/shared').TaskPriority, string> = {
  LOW: colors.muted, MEDIUM: colors.brand, HIGH: colors.warn, CRITICAL: colors.danger,
};
export const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const kpiValue = (v: number | null, unit: string | null) => (v === null ? '—' : `${v}${unit ? ` ${unit}` : ''}`);
export const REVIEW_COLORS: Record<import('@bts/shared').ReviewStatus, string> = { DRAFT: colors.warn, SHARED: colors.brand, ACKNOWLEDGED: colors.ok };
