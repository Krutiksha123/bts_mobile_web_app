/**
 * Default company policies used until HR and the Director confirm the real ones.
 *
 * Every value here is an ASSUMPTION made to unblock development (scope doc
 * sections 7, 8 and 14 say these rules must be agreed first). They are stored
 * in the app_settings table and can be changed from Settings without a code
 * change. See docs/ASSUMPTIONS.md for the full list of open questions.
 */
export const POLICY_DEFAULTS = {
  'org.timezone': 'Asia/Kolkata',
  'org.weekOff': ['SAT', 'SUN'], // ASSUMPTION: 5-day week
  'attendance.shift': { start: '09:30', end: '18:30', graceMinutes: 15, minHalfDayHours: 4, minFullDayHours: 8 },
  'attendance.capture': {
    location: false, // ASSUMPTION: off until a privacy policy is approved (doc section 7 and 13)
    selfie: false,
    allowWorkFromHome: true,
  },
  'attendance.reminderTime': '10:00',
  'leave.approvalChain': ['REPORTING_MANAGER'], // ASSUMPTION: single-level approval by reporting manager
  'leave.escalateAfterHours': 48,
  'leave.allowHalfDay': true,
  // Leave types and quotas live in the leave_types table (seeded with CL 12, SL 6, EL 15, LOP).
  // ASSUMPTION: first-year quota is pro-rated by joining month.
  'leave.prorateFirstYear': true,
  'tasks.dailyUpdateCutoff': '19:00',
  // Only the starting times for the three default report schedules; after that they are edited under Reports & MIS.
  'reports.schedule': { daily: '09:00', weekly: 'MON 09:00', monthly: '1 09:00' },
} as const;

export type PolicyKey = keyof typeof POLICY_DEFAULTS;
