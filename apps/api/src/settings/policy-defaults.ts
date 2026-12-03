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
  'leave.types': [
    // ASSUMPTION: typical Indian private-company defaults; HR to confirm
    { code: 'CL', name: 'Casual Leave', annualQuota: 12, carryForward: 0 },
    { code: 'SL', name: 'Sick Leave', annualQuota: 6, carryForward: 0 },
    { code: 'EL', name: 'Earned Leave', annualQuota: 15, carryForward: 30 },
    { code: 'LOP', name: 'Loss of Pay', annualQuota: null, carryForward: 0 },
  ],
  'tasks.dailyUpdateCutoff': '19:00',
  'reports.schedule': { daily: '09:00', weekly: 'MON 09:00', monthly: '1 09:00' },
} as const;

export type PolicyKey = keyof typeof POLICY_DEFAULTS;
