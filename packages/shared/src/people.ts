import type { PersonRef, TaskStatus } from './work';

// ---------------------------------------------------------------- KPI

export const KPI_DIRECTIONS = ['HIGHER_IS_BETTER', 'LOWER_IS_BETTER'] as const;
export type KpiDirection = (typeof KPI_DIRECTIONS)[number];
export const KPI_PERIODS = ['MONTHLY', 'QUARTERLY', 'HALF_YEARLY', 'YEARLY'] as const;
export type KpiPeriod = (typeof KPI_PERIODS)[number];
export const KPI_PERIOD_LABELS: Record<KpiPeriod, string> = { MONTHLY: 'Monthly', QUARTERLY: 'Quarterly', HALF_YEARLY: 'Half-yearly', YEARLY: 'Yearly' };
export const KPI_DIRECTION_LABELS: Record<KpiDirection, string> = { HIGHER_IS_BETTER: 'Higher is better', LOWER_IS_BETTER: 'Lower is better' };

/**
 * KPI scoring (assumption, see docs/ASSUMPTIONS.md):
 * - Higher is better: achieved / target.
 * - Lower is better: target / achieved (achieved 0 counts as fully met).
 * Percent is shown uncapped; the weighted score caps each KPI at 100%.
 */
export function kpiPercent(direction: KpiDirection, target: number, actual: number | null): number | null {
  if (actual === null) return null;
  if (direction === 'HIGHER_IS_BETTER') return target > 0 ? Math.round((actual / target) * 1000) / 10 : actual > 0 ? 100 : 0;
  if (actual <= 0) return 100;
  return Math.round((target / actual) * 1000) / 10;
}

/** Weighted score of several KPIs, each capped at 100%. KPIs without weightage share equally. */
export function weightedKpiScore(kpis: { weightage: number; percent: number | null }[]): number | null {
  const rated = kpis.filter((k) => k.percent !== null);
  if (!rated.length) return null;
  const totalWeight = rated.reduce((a, k) => a + k.weightage, 0);
  const sum = rated.reduce((a, k) => a + Math.min(100, k.percent!) * (totalWeight > 0 ? k.weightage : 1), 0);
  return Math.round((sum / (totalWeight > 0 ? totalWeight : rated.length)) * 10) / 10;
}

export interface KpiTemplateDto {
  id: string;
  title: string;
  description: string | null;
  unit: string | null;
  direction: KpiDirection;
  defaultTarget: number | null;
  weightage: number;
  period: KpiPeriod;
  measurement: string | null;
  department: { id: string; name: string } | null;
  designation: { id: string; title: string } | null;
  isActive: boolean;
  inUse: number;
}

export interface KpiUpdateDto {
  id: string;
  value: number;
  note: string | null;
  evidenceLink: string | null;
  recordedBy: string | null;
  byManager: boolean;
  date: string;
  createdAt: string;
}

export interface KpiDto {
  id: string;
  templateId: string | null;
  employee: PersonRef;
  assignedBy: PersonRef | null;
  title: string;
  description: string | null;
  unit: string | null;
  direction: KpiDirection;
  target: number;
  weightage: number;
  measurement: string | null;
  periodStart: string;
  periodEnd: string;
  status: 'ACTIVE' | 'CLOSED';
  actual: number | null;
  percent: number | null;
  lastUpdateAt: string | null;
  updateCount: number;
  canManage: boolean;
  canUpdate: boolean;
}

export interface KpiDetailDto extends KpiDto {
  updates: KpiUpdateDto[];
}

export interface KpiEmployeeSummary {
  employee: PersonRef;
  kpiCount: number;
  withProgress: number;
  score: number | null;
  totalWeight: number;
}

// ---------------------------------------------------------------- performance

export const REVIEW_STATUSES = ['DRAFT', 'SHARED', 'ACKNOWLEDGED'] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];
export const REVIEW_STATUS_LABELS: Record<ReviewStatus, string> = { DRAFT: 'Draft', SHARED: 'Shared with employee', ACKNOWLEDGED: 'Acknowledged' };
export const RATING_LABELS: Record<number, string> = { 1: 'Needs significant improvement', 2: 'Needs improvement', 3: 'Meets expectations', 4: 'Exceeds expectations', 5: 'Outstanding' };

/** Measured data for a review period. Kept apart from the manager's own assessment. */
export interface MeasuredSummary {
  periodStart: string;
  periodEnd: string;
  kpiScore: number | null;
  kpis: { id: string; title: string; target: number; actual: number | null; percent: number | null; weightage: number; unit: string | null }[];
  tasks: {
    assigned: number;
    completed: number;
    completedOnTime: number;
    overdueOpen: number;
    byStatus: Partial<Record<TaskStatus, number>>;
    updatesPosted: number;
    updatesAccepted: number;
    hoursLogged: number;
  };
  projects: { id: string; code: string; name: string; tasksCompleted: number }[];
  achievements: { id: string; title: string; date: string }[];
  generatedAt: string;
}

export interface ReviewDto {
  id: string;
  employee: PersonRef;
  reviewer: PersonRef | null;
  periodLabel: string;
  periodStart: string;
  periodEnd: string;
  dueDate: string | null;
  status: ReviewStatus;
  rating: number | null;
  strengths: string | null;
  improvements: string | null;
  feedback: string | null;
  /** Only returned to reviewers, never to the employee. */
  privateNotes: string | null;
  selfAssessment: string | null;
  employeeNote: string | null;
  measured: MeasuredSummary | null;
  sharedAt: string | null;
  acknowledgedAt: string | null;
  updatedAt: string;
  canEdit: boolean;
  isMine: boolean;
}

// ---------------------------------------------------------------- achievements

export const ACHIEVEMENT_CATEGORIES = ['AWARD', 'CLIENT_APPRECIATION', 'MILESTONE', 'CERTIFICATION', 'INNOVATION', 'OTHER'] as const;
export type AchievementCategory = (typeof ACHIEVEMENT_CATEGORIES)[number];
export const ACHIEVEMENT_CATEGORY_LABELS: Record<AchievementCategory, string> = {
  AWARD: 'Award', CLIENT_APPRECIATION: 'Client appreciation', MILESTONE: 'Milestone', CERTIFICATION: 'Certification', INNOVATION: 'Innovation', OTHER: 'Other',
};
export type AchievementStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface AchievementDto {
  id: string;
  employee: PersonRef & { department: string | null };
  createdBy: PersonRef | null;
  title: string;
  description: string | null;
  category: AchievementCategory;
  date: string;
  evidenceLink: string | null;
  status: AchievementStatus;
  reviewedBy: PersonRef | null;
  reviewNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
  canReview: boolean;
  canEdit: boolean;
}

// ---------------------------------------------------------------- onboarding

export const ONBOARDING_OWNERS = ['HR', 'MANAGER', 'EMPLOYEE'] as const;
export type OnboardingOwner = (typeof ONBOARDING_OWNERS)[number];
export const ONBOARDING_OWNER_LABELS: Record<OnboardingOwner, string> = { HR: 'HR', MANAGER: 'Manager', EMPLOYEE: 'Employee' };
export type OnboardingItemStatus = 'PENDING' | 'SUBMITTED' | 'DONE';

export interface OnboardingTemplateItemDto {
  id: string;
  title: string;
  description: string | null;
  owner: OnboardingOwner;
  isDocument: boolean;
  dueOffsetDays: number;
  sortOrder: number;
  isActive: boolean;
}

export interface OnboardingItemDto {
  id: string;
  title: string;
  description: string | null;
  owner: OnboardingOwner;
  isDocument: boolean;
  dueDate: string | null;
  overdue: boolean;
  status: OnboardingItemStatus;
  note: string | null;
  fileName: string | null;
  hasFile: boolean;
  doneBy: string | null;
  doneAt: string | null;
  canAct: boolean;
}

export interface OnboardingDto {
  id: string;
  employee: PersonRef & { dateOfJoining: string; department: string | null; manager: string | null };
  startedAt: string;
  completedAt: string | null;
  total: number;
  done: number;
  percent: number;
  overdue: number;
  items: OnboardingItemDto[];
}

export interface OnboardingSummaryDto {
  id: string;
  employee: PersonRef & { dateOfJoining: string; department: string | null };
  total: number;
  done: number;
  percent: number;
  overdue: number;
  completedAt: string | null;
}
