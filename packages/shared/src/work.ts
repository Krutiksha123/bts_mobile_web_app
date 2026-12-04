export const PROJECT_STATUSES = ['PLANNED', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'CANCELLED'] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const TASK_STATUSES = ['NOT_STARTED', 'IN_PROGRESS', 'BLOCKED', 'SUBMITTED', 'COMPLETED', 'CANCELLED'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
/** Statuses the task owner can set (scope doc section 6). Cancelling is for the assigner. */
export const OWNER_TASK_STATUSES: TaskStatus[] = ['NOT_STARTED', 'IN_PROGRESS', 'BLOCKED', 'SUBMITTED', 'COMPLETED'];
export const OPEN_TASK_STATUSES: TaskStatus[] = ['NOT_STARTED', 'IN_PROGRESS', 'BLOCKED', 'SUBMITTED'];

export const TASK_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const UPDATE_REVIEWS = ['PENDING', 'ACCEPTED', 'CLARIFICATION'] as const;
export type UpdateReview = (typeof UPDATE_REVIEWS)[number];

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  NOT_STARTED: 'Not started', IN_PROGRESS: 'In progress', BLOCKED: 'Blocked', SUBMITTED: 'Submitted', COMPLETED: 'Completed', CANCELLED: 'Cancelled',
};
export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  PLANNED: 'Planned', ACTIVE: 'Active', ON_HOLD: 'On hold', COMPLETED: 'Completed', CANCELLED: 'Cancelled',
};

export interface PersonRef { id: string; fullName: string; employeeCode: string }

export interface ProjectProgress {
  totalTasks: number;
  completedTasks: number;
  openTasks: number;
  blockedTasks: number;
  overdueTasks: number;
  percent: number | null; // completed / (total - cancelled)
  milestonesDone: number;
  milestonesTotal: number;
  delayedMilestones: number;
}

export interface ProjectSummaryDto {
  id: string;
  code: string;
  name: string;
  client: string | null;
  status: ProjectStatus;
  owner: PersonRef | null;
  startDate: string | null;
  endDate: string | null;
  memberCount: number;
  progress: ProjectProgress;
}

export interface MilestoneDto {
  id: string;
  title: string;
  dueDate: string | null;
  completedAt: string | null;
  delayed: boolean;
  taskCount: number;
  completedTaskCount: number;
}

export interface ProjectDto extends ProjectSummaryDto {
  description: string | null;
  members: (PersonRef & { role: string | null })[];
  milestones: MilestoneDto[];
  canManage: boolean;
}

export interface TaskDto {
  id: string;
  number: number;
  title: string;
  description: string | null;
  project: { id: string; code: string; name: string } | null;
  milestone: { id: string; title: string } | null;
  owner: PersonRef;
  createdBy: PersonRef | null;
  priority: TaskPriority;
  status: TaskStatus;
  progress: number;
  startDate: string | null;
  dueDate: string | null;
  overdue: boolean;
  completedAt: string | null;
  lastUpdateDate: string | null;
  updatedToday: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TaskCommentDto { id: string; author: string; body: string; createdAt: string }
export interface TaskAttachmentDto { id: string; name: string; url: string | null; isFile: boolean; sizeBytes: number | null; uploadedBy: string; createdAt: string }

export interface DailyUpdateDto {
  id: string;
  task: { id: string; number: number; title: string };
  employee: PersonRef;
  date: string;
  workDone: string;
  nextSteps: string | null;
  blockers: string | null;
  status: TaskStatus;
  progress: number | null;
  hoursSpent: number | null;
  link: string | null;
  review: UpdateReview;
  reviewNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export interface TaskDetailDto extends TaskDto {
  comments: TaskCommentDto[];
  attachments: TaskAttachmentDto[];
  updates: DailyUpdateDto[];
  canEdit: boolean; // assigner or manager: edit fields, cancel, review
  canUpdate: boolean; // owner: status and daily updates
}

export interface TaskSummaryDto {
  total: number;
  notStarted: number;
  inProgress: number;
  blocked: number;
  submitted: number;
  completed: number;
  overdue: number;
  noUpdateToday: number;
  updatesToReview: number;
}
