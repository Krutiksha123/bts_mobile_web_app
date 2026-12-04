import {
  ACHIEVEMENT_CATEGORY_LABELS, MIS_SECTION_LABELS, PROJECT_STATUS_LABELS, REVIEW_STATUS_LABELS, TASK_STATUS_LABELS,
  type AchievementCategory, type MisReport, type MisSection, type ProjectStatus, type ReviewStatus, type TaskStatus,
} from '@bts/shared';

type Cell = string | number | null;
export interface LayoutTable { title: string; columns: string[]; rows: Cell[][] }
export interface LayoutSection { key: MisSection; title: string; figures: [string, Cell][]; tables: LayoutTable[] }
export interface ReportLayout { title: string; subtitle: string; sections: LayoutSection[] }

const pct = (n: number | null) => (n === null ? '—' : `${n}%`);
const labelled = <K extends string>(rec: Partial<Record<K, number>>, labels: Record<K, string>) =>
  (Object.entries(rec) as [K, number][]).map(([k, v]) => [labels[k] ?? k, v] as Cell[]);

/** One neutral layout of a report, used by the Excel, PDF and email versions. */
export function layoutReport(r: MisReport, title = 'MIS report'): ReportLayout {
  const sections: LayoutSection[] = [];
  const add = (key: MisSection, figures: [string, Cell][], tables: LayoutTable[]) =>
    sections.push({ key, title: MIS_SECTION_LABELS[key], figures, tables: tables.filter((t) => t.rows.length) });

  if (r.workforce) {
    const w = r.workforce;
    add('workforce', [
      ['Active employees', w.active], ['New joiners', w.newJoiners.length], ['Onboarding in progress', w.onboarding.open],
      ['Onboarding completed', w.onboarding.completedInPeriod], ['Overdue onboarding items', w.onboarding.overdueItems],
    ], [
      { title: 'Headcount by department', columns: ['Department', 'Employees'], rows: w.byDepartment.map((d) => [d.name, d.count]) },
      { title: 'New joiners', columns: ['Employee', 'Code', 'Department', 'Joined'], rows: w.newJoiners.map((e) => [e.fullName, e.employeeCode, e.department, e.dateOfJoining]) },
    ]);
  }
  if (r.attendance) {
    const a = r.attendance;
    add('attendance', [
      [`Present on ${a.date}`, `${a.snapshot.present} of ${a.snapshot.expected}`], ['Late', a.snapshot.late], ['On leave', a.snapshot.onLeave],
      ['Not checked in / absent', a.snapshot.notMarked], ['Missed check-out', a.snapshot.missedCheckout], ['Remote', a.snapshot.workFromHome],
      ['Attendance % for the period', pct(a.period.attendancePercent)], ['Late marks', a.period.lateMarks], ['Absent days', a.period.absentDays], ['Leave days', a.period.leaveDays],
    ], [
      { title: 'Attendance by department', columns: ['Department', 'Attendance %', 'Late marks', 'Absent days'], rows: a.byDepartment.map((d) => [d.name, pct(d.attendancePercent), d.lateMarks, d.absentDays]) },
      { title: 'Daily attendance', columns: ['Date', 'Present', 'On leave', 'Absent'], rows: a.trend.map((t) => [t.date, t.present, t.onLeave, t.absent]) },
    ]);
  }
  if (r.leave) {
    const l = r.leave;
    add('leave', [['Pending requests (now)', l.pending], ['Approved', l.approved], ['Rejected', l.rejected], ['Leave days taken', l.daysTaken]], [
      { title: 'Leave by type', columns: ['Type', 'Days'], rows: l.byType.map((t) => [t.name, t.days]) },
      { title: 'Leave by department', columns: ['Department', 'Requests', 'Days'], rows: l.byDepartment.map((d) => [d.name, d.requests, d.days]) },
    ]);
  }
  if (r.tasks) {
    const t = r.tasks;
    const taskRows = (rows: typeof t.criticalOverdue) => rows.map((x) => [`#${x.number}`, x.title, x.owner, x.project, x.priority, TASK_STATUS_LABELS[x.status], x.dueDate]);
    const cols = ['Task', 'Title', 'Owner', 'Project', 'Priority', 'Status', 'Due'];
    add('tasks', [
      ['Open tasks', t.open], ['Assigned in period', t.assignedInPeriod], ['Completed in period', t.completedInPeriod], ['Completed on time', t.completedOnTime],
      ['Overdue', t.overdue], ['In progress with no update', t.noUpdateToday],
      ...(labelled(t.byStatus, TASK_STATUS_LABELS as Record<TaskStatus, string>) as [string, Cell][]),
    ], [
      { title: 'Tasks by department', columns: ['Department', 'Open', 'Completed', 'Overdue'], rows: t.byDepartment.map((d) => [d.name, d.open, d.completed, d.overdue]) },
      { title: 'Critical overdue tasks', columns: cols, rows: taskRows(t.criticalOverdue) },
      { title: 'Tasks without an update', columns: cols, rows: taskRows(t.withoutUpdate) },
    ]);
  }
  if (r.projects) {
    const p = r.projects;
    add('projects', [['Active projects', p.active], ...(labelled(p.byStatus, PROJECT_STATUS_LABELS as Record<ProjectStatus, string>) as [string, Cell][])], [
      {
        title: 'Project status', columns: ['Code', 'Project', 'Status', 'Owner', 'Progress', 'Milestones', 'Delayed milestones', 'Blocked tasks'],
        rows: p.list.map((x) => [x.code, x.name, PROJECT_STATUS_LABELS[x.status], x.owner, `${x.percent}%`, `${x.milestonesDone}/${x.milestonesTotal}`, x.delayedMilestones, x.blockedTasks]),
      },
      { title: 'Open blockers', columns: ['Task', 'Project', 'Owner', 'Blocker', 'Reported'], rows: p.blockers.map((b) => [`#${b.taskNumber} ${b.task}`, b.project, b.owner, b.blocker, b.date]) },
    ]);
  }
  if (r.kpi) {
    const k = r.kpi;
    add('kpi', [
      ['KPIs assigned', k.assigned], ['With progress recorded', k.withProgress], ['Achieved (100% or more)', k.achieved], ['Not yet achieved', k.pending],
      ['Average weighted score', pct(k.averageScore)], ['Progress updates in period', k.updatesInPeriod],
    ], [{ title: 'KPI score by department', columns: ['Department', 'People with KPIs', 'Average score'], rows: k.byDepartment.map((d) => [d.name, d.people, pct(d.averageScore)]) }]);
  }
  if (r.performance) {
    const p = r.performance;
    add('performance', [
      ...(labelled(p.byStatus, REVIEW_STATUS_LABELS as Record<ReviewStatus, string>) as [string, Cell][]),
      ['Overdue drafts', p.overdueDrafts], ['Feedback completion', pct(p.feedbackCompletion)],
      ...(Object.entries(p.ratings).map(([k, v]) => [`Rated ${k}`, v]) as [string, Cell][]),
    ], [{ title: 'Reviews by department', columns: ['Department', 'Reviews', 'Shared', 'Average rating'], rows: p.byDepartment.map((d) => [d.name, d.reviews, d.shared, d.averageRating]) }]);
  }
  if (r.achievements) {
    const a = r.achievements;
    add('achievements', [
      ['Approved in period', a.approvedInPeriod], ['Waiting for review', a.pendingReview],
      ...(labelled(a.byCategory, ACHIEVEMENT_CATEGORY_LABELS as Record<AchievementCategory, string>) as [string, Cell][]),
    ], [
      { title: 'Achievements by department', columns: ['Department', 'Achievements'], rows: a.byDepartment.map((d) => [d.name, d.count]) },
      { title: 'Recent achievements', columns: ['Date', 'Employee', 'Department', 'Category', 'Title'], rows: a.recent.map((x) => [x.date, x.employee, x.department, ACHIEVEMENT_CATEGORY_LABELS[x.category], x.title]) },
    ]);
  }
  const period = r.periodStart === r.periodEnd ? r.periodStart : `${r.periodStart} to ${r.periodEnd}`;
  return { title, subtitle: `${r.scopeLabel} · ${period} · generated ${r.generatedAt.replace('T', ' ').slice(0, 16)} UTC`, sections };
}
