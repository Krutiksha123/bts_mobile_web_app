import type { AchievementCategory, ReviewStatus } from './people';
import type { PersonRef, ProjectStatus, TaskPriority, TaskStatus } from './work';

// ---------------------------------------------------------------- MIS dashboard

export const MIS_SECTIONS = ['workforce', 'attendance', 'leave', 'tasks', 'projects', 'kpi', 'performance', 'achievements'] as const;
export type MisSection = (typeof MIS_SECTIONS)[number];
export const MIS_SECTION_LABELS: Record<MisSection, string> = {
  workforce: 'Workforce', attendance: 'Attendance', leave: 'Leave', tasks: 'Tasks', projects: 'Projects', kpi: 'KPI', performance: 'Performance', achievements: 'Achievements',
};

export interface DeptRow { id: string | null; name: string }

export interface MisWorkforce {
  active: number;
  byDepartment: (DeptRow & { count: number })[];
  newJoiners: (PersonRef & { dateOfJoining: string; department: string | null })[];
  onboarding: { open: number; completedInPeriod: number; overdueItems: number };
}

export interface MisAttendance {
  /** The day the snapshot is for: the period end, or today if the period runs past it. */
  date: string;
  snapshot: { expected: number; present: number; late: number; onLeave: number; notMarked: number; missedCheckout: number; workFromHome: number };
  period: { attendancePercent: number | null; lateMarks: number; absentDays: number; leaveDays: number };
  byDepartment: (DeptRow & { attendancePercent: number | null; lateMarks: number; absentDays: number })[];
  trend: { date: string; present: number; onLeave: number; absent: number }[];
}

export interface MisLeave {
  pending: number;
  approved: number;
  rejected: number;
  daysTaken: number;
  byType: { name: string; days: number }[];
  byDepartment: (DeptRow & { days: number; requests: number })[];
}

export interface MisTaskRow { id: string; number: number; title: string; owner: string; dueDate: string | null; priority: TaskPriority; status: TaskStatus; project: string | null }

export interface MisTasks {
  open: number;
  assignedInPeriod: number;
  completedInPeriod: number;
  completedOnTime: number;
  byStatus: Partial<Record<TaskStatus, number>>;
  overdue: number;
  noUpdateToday: number;
  byDepartment: (DeptRow & { open: number; completed: number; overdue: number })[];
  criticalOverdue: MisTaskRow[];
  withoutUpdate: MisTaskRow[];
}

export interface MisProjects {
  active: number;
  byStatus: Partial<Record<ProjectStatus, number>>;
  list: { id: string; code: string; name: string; status: ProjectStatus; percent: number; milestonesDone: number; milestonesTotal: number; delayedMilestones: number; blockedTasks: number; owner: string | null }[];
  blockers: { taskId: string; taskNumber: number; task: string; project: string | null; owner: string; blocker: string; date: string }[];
}

export interface MisKpi {
  assigned: number;
  withProgress: number;
  achieved: number;
  pending: number;
  averageScore: number | null;
  updatesInPeriod: number;
  byDepartment: (DeptRow & { people: number; averageScore: number | null })[];
}

export interface MisPerformance {
  byStatus: Partial<Record<ReviewStatus, number>>;
  overdueDrafts: number;
  feedbackCompletion: number | null;
  ratings: Record<'1' | '2' | '3' | '4' | '5', number>;
  byDepartment: (DeptRow & { reviews: number; shared: number; averageRating: number | null })[];
}

export interface MisAchievements {
  approvedInPeriod: number;
  pendingReview: number;
  byCategory: Partial<Record<AchievementCategory, number>>;
  byDepartment: (DeptRow & { count: number })[];
  recent: { id: string; title: string; employee: string; department: string | null; date: string; category: AchievementCategory }[];
}

export interface MisReport {
  scopeLabel: string;
  department: DeptRow | null;
  periodStart: string;
  periodEnd: string;
  generatedAt: string;
  sections: MisSection[];
  workforce?: MisWorkforce;
  attendance?: MisAttendance;
  leave?: MisLeave;
  tasks?: MisTasks;
  projects?: MisProjects;
  kpi?: MisKpi;
  performance?: MisPerformance;
  achievements?: MisAchievements;
}

// ---------------------------------------------------------------- scheduled reports

export const REPORT_FREQUENCIES = ['DAILY', 'WEEKLY', 'MONTHLY'] as const;
export type ReportFrequency = (typeof REPORT_FREQUENCIES)[number];
export const REPORT_FREQUENCY_LABELS: Record<ReportFrequency, string> = { DAILY: 'Daily', WEEKLY: 'Weekly', MONTHLY: 'Monthly' };
export const WEEKDAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export interface ReportScheduleDto {
  id: string;
  name: string;
  frequency: ReportFrequency;
  time: string;
  weekday: Weekday | null;
  dayOfMonth: number | null;
  sections: MisSection[];
  recipients: (PersonRef & { email: string })[];
  attachExcel: boolean;
  attachPdf: boolean;
  isActive: boolean;
  lastPeriod: string | null;
  nextRunAt: string | null;
  updatedAt: string;
}

export interface ReportRunDto {
  id: string;
  scheduleId: string | null;
  name: string;
  frequency: ReportFrequency | null;
  periodStart: string;
  periodEnd: string;
  generatedAt: string;
  recipient: string | null;
  emailStatus: string | null;
}

export interface ReportRunDetailDto extends ReportRunDto {
  report: MisReport;
}

export interface ReportRecipientOption extends PersonRef {
  email: string;
  roles: string[];
}
