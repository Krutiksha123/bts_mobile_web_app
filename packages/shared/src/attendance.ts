import type { WorkMode } from './types';

export const REQUEST_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

/**
 * Status of one employee on one day, worked out from attendance records,
 * approved leave, holidays and the week-off policy.
 */
export const DAY_STATUSES = [
  'PRESENT', // full day worked
  'HALF_DAY', // worked at least the half-day minimum
  'SHORT', // checked in and out but below the half-day minimum
  'WORKING', // today, checked in, not yet checked out
  'MISSED_CHECKOUT', // past day, checked in but never checked out
  'ON_LEAVE',
  'HALF_DAY_LEAVE',
  'ABSENT', // past working day with no record and no leave
  'NOT_MARKED', // today, no check-in yet
  'HOLIDAY',
  'WEEK_OFF',
  'UPCOMING', // future day
] as const;
export type DayStatus = (typeof DAY_STATUSES)[number];

export const DAY_STATUS_LABELS: Record<DayStatus, string> = {
  PRESENT: 'Present',
  HALF_DAY: 'Half day',
  SHORT: 'Short hours',
  WORKING: 'Working',
  MISSED_CHECKOUT: 'Missed check-out',
  ON_LEAVE: 'On leave',
  HALF_DAY_LEAVE: 'Half-day leave',
  ABSENT: 'Absent',
  NOT_MARKED: 'Not marked',
  HOLIDAY: 'Holiday',
  WEEK_OFF: 'Week off',
  UPCOMING: '',
};

export interface AttendanceDay {
  date: string; // YYYY-MM-DD (company time zone)
  status: DayStatus;
  checkInAt: string | null; // ISO instant
  checkOutAt: string | null;
  checkIn: string | null; // HH:MM local
  checkOut: string | null;
  workedMinutes: number | null;
  isLate: boolean;
  workMode: WorkMode | null;
  holidayName?: string;
  leaveType?: string;
}

export interface AttendanceMonth {
  employeeId: string;
  month: string; // YYYY-MM
  days: AttendanceDay[];
  summary: {
    present: number;
    halfDay: number;
    late: number;
    absent: number;
    onLeave: number;
    workingDays: number;
    attendancePercent: number | null;
  };
}

export interface TodayAttendance {
  date: string;
  isWorkingDay: boolean;
  holidayName: string | null;
  onLeave: boolean;
  record: AttendanceDay | null;
  shift: { start: string; end: string; graceMinutes: number };
  allowWorkFromHome: boolean;
}

export interface RegisterRow {
  employee: { id: string; fullName: string; employeeCode: string; department: string | null };
  day: AttendanceDay;
}

export interface CorrectionDto {
  id: string;
  employee: { id: string; fullName: string; employeeCode: string };
  date: string;
  requestedCheckIn: string | null;
  requestedCheckOut: string | null;
  reason: string;
  status: RequestStatus;
  reviewer: { id: string; fullName: string } | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  createdAt: string;
}

export interface LeaveTypeDto {
  id: string;
  code: string;
  name: string;
  annualQuota: number | null;
  carryForward: number;
  isPaid: boolean;
  allowHalfDay: boolean;
  isActive: boolean;
}

export interface LeaveBalanceDto {
  leaveType: { id: string; code: string; name: string; unlimited: boolean };
  year: number;
  allocated: number;
  carriedIn: number;
  adjustment: number;
  used: number;
  pending: number;
  available: number | null; // null = unlimited
}

export interface LeaveRequestDto {
  id: string;
  employee: { id: string; fullName: string; employeeCode: string };
  leaveType: { id: string; code: string; name: string };
  startDate: string;
  endDate: string;
  halfDay: boolean;
  days: number;
  reason: string;
  status: RequestStatus;
  approver: { id: string; fullName: string } | null;
  decidedAt: string | null;
  decisionNote: string | null;
  createdAt: string;
}

export interface HolidayDto {
  id: string;
  date: string;
  name: string;
  optional: boolean;
}

export interface NotificationDto {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}
