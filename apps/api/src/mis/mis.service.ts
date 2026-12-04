import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  hasPermission, kpiPercent, MIS_SECTIONS, weightedKpiScore,
  type AttendanceDay, type DeptRow, type MisProjects, type MisReport, type MisSection, type MisTaskRow, type TaskPriority, type TaskStatus,
} from '@bts/shared';
import { AccessService } from '../access/access.service';
import { AttendanceService, summarise } from '../attendance/attendance.service';
import { WorkCalendarService } from '../attendance/work-calendar.service';
import type { RequestUser } from '../common/request-user';
import { addDays, dateOnly, eachDate, isoDate, zonedToUtc } from '../common/time/tz';
import { PrismaService } from '../prisma/prisma.service';

export interface MisQuery {
  from: string;
  to: string;
  departmentId?: string | null;
  sections?: MisSection[];
}

const OPEN: TaskStatus[] = ['NOT_STARTED', 'IN_PROGRESS', 'BLOCKED', 'SUBMITTED'];
const PRIORITY_RANK: Record<TaskPriority, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
const NO_DEPT: DeptRow = { id: null, name: 'No department' };
const round1 = (n: number) => Math.round(n * 10) / 10;
const avg = (xs: number[]) => (xs.length ? round1(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
const name = (e: { firstName: string; lastName: string }) => `${e.firstName} ${e.lastName}`;

interface Emp {
  id: string; firstName: string; lastName: string; employeeCode: string; status: string; dateOfJoining: Date; departmentId: string | null;
}

/** Context shared by every section of one report. */
interface Ctx {
  user: RequestUser;
  ids: string[] | null;
  from: string;
  to: string;
  today: string;
  asOf: string;
  start: Date; // period start, company time, as an instant
  end: Date; // the instant after the period ends
  emps: Map<string, Emp>;
  depts: Map<string, string>;
}

/**
 * Builds the MIS dashboard (scope section 9) from the module records, limited to what
 * the user may see. Scheduled reports call the same code for each recipient.
 */
@Injectable()
export class MisService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly calendar: WorkCalendarService,
    private readonly attendance: AttendanceService,
  ) {}

  /** Sections this user may see. Reviews stay with reviewers (HR does not see them). */
  allowedSections(user: RequestUser): MisSection[] {
    return MIS_SECTIONS.filter((s) => s !== 'performance' || hasPermission(user.roles, 'performance.review'));
  }

  async build(user: RequestUser, q: MisQuery): Promise<MisReport> {
    if (q.from > q.to) throw new BadRequestException('The start date must be on or before the end date.');
    if (eachDate(q.from, q.to).length > 400) throw new BadRequestException('Choose a period of up to about a year.');
    const allowed = this.allowedSections(user);
    const sections = q.sections?.length ? allowed.filter((s) => q.sections!.includes(s)) : allowed;

    let ids = await this.access.visibleEmployeeIds(user);
    let department: DeptRow | null = null;
    if (q.departmentId) {
      const d = await this.prisma.department.findUnique({ where: { id: q.departmentId } });
      if (!d) throw new NotFoundException('Department not found');
      department = { id: d.id, name: d.name };
      const inDept = (await this.prisma.employee.findMany({ where: { departmentId: d.id }, select: { id: true } })).map((e) => e.id);
      ids = ids === null ? inDept : ids.filter((id) => inDept.includes(id));
    }
    const scopeLabel = department ? department.name
      : ids === null ? 'Company' : user.scope === 'DEPARTMENT' ? 'Your departments' : user.scope === 'TEAM' ? 'Your team' : 'You';

    const [tz, today, empRows, deptRows] = await Promise.all([
      this.calendar.timezone(), this.calendar.today(),
      this.prisma.employee.findMany({
        where: ids === null ? {} : { id: { in: ids } },
        select: { id: true, firstName: true, lastName: true, employeeCode: true, status: true, dateOfJoining: true, departmentId: true },
      }),
      this.prisma.department.findMany({ select: { id: true, name: true } }),
    ]);
    const ctx: Ctx = {
      user, ids, from: q.from, to: q.to, today,
      asOf: q.to < today ? q.to : today,
      start: zonedToUtc(q.from, '00:00', tz),
      end: zonedToUtc(addDays(q.to, 1), '00:00', tz),
      emps: new Map(empRows.map((e) => [e.id, e])),
      depts: new Map(deptRows.map((d) => [d.id, d.name])),
    };

    const report: MisReport = { scopeLabel, department, periodStart: q.from, periodEnd: q.to, generatedAt: new Date().toISOString(), sections };
    for (const s of sections) {
      if (s === 'workforce') report.workforce = await this.workforce(ctx);
      if (s === 'attendance') report.attendance = await this.attendanceSection(ctx);
      if (s === 'leave') report.leave = await this.leave(ctx);
      if (s === 'tasks') report.tasks = await this.tasks(ctx);
      if (s === 'projects') report.projects = await this.projects(ctx);
      if (s === 'kpi') report.kpi = await this.kpi(ctx);
      if (s === 'performance') report.performance = await this.performance(ctx);
      if (s === 'achievements') report.achievements = await this.achievements(ctx);
    }
    return report;
  }

  // ---------------------------------------------------------------- helpers

  private scoped(ctx: Ctx, field = 'employeeId') {
    return ctx.ids === null ? {} : { [field]: { in: ctx.ids } };
  }

  private dept(ctx: Ctx, empId: string): DeptRow {
    const d = ctx.emps.get(empId)?.departmentId;
    return d ? { id: d, name: ctx.depts.get(d) ?? 'Unknown' } : NO_DEPT;
  }

  /** Group values by the employee's department, sorted by department name. */
  private byDept<T>(ctx: Ctx, rows: { empId: string; v: T }[]): { dept: DeptRow; values: T[] }[] {
    const m = new Map<string, { dept: DeptRow; values: T[] }>();
    for (const r of rows) {
      const d = this.dept(ctx, r.empId);
      const key = d.id ?? '';
      if (!m.has(key)) m.set(key, { dept: d, values: [] });
      m.get(key)!.values.push(r.v);
    }
    return [...m.values()].sort((a, b) => a.dept.name.localeCompare(b.dept.name));
  }

  private activeEmps(ctx: Ctx, onDate = ctx.asOf) {
    return [...ctx.emps.values()].filter((e) => e.status === 'ACTIVE' && isoDate(e.dateOfJoining) <= onDate);
  }

  private inPeriod(ctx: Ctx) {
    return { gte: ctx.start, lt: ctx.end };
  }

  private periodDates(ctx: Ctx) {
    return { gte: dateOnly(ctx.from), lte: dateOnly(ctx.to) };
  }

  // ---------------------------------------------------------------- sections

  private async workforce(ctx: Ctx): Promise<NonNullable<MisReport['workforce']>> {
    const active = this.activeEmps(ctx, ctx.to);
    const joiners = [...ctx.emps.values()]
      .filter((e) => e.status === 'ACTIVE' && isoDate(e.dateOfJoining) >= ctx.from && isoDate(e.dateOfJoining) <= ctx.to)
      .sort((a, b) => +a.dateOfJoining - +b.dateOfJoining);
    const checklists = await this.prisma.onboardingChecklist.findMany({
      where: this.scoped(ctx),
      select: { completedAt: true, items: { where: { status: { not: 'DONE' }, dueDate: { lt: dateOnly(ctx.today) } }, select: { id: true } } },
    });
    return {
      active: active.length,
      byDepartment: this.byDept(ctx, active.map((e) => ({ empId: e.id, v: 1 }))).map((g) => ({ ...g.dept, count: g.values.length })),
      newJoiners: joiners.map((e) => ({
        id: e.id, fullName: name(e), employeeCode: e.employeeCode, dateOfJoining: isoDate(e.dateOfJoining), department: this.dept(ctx, e.id).id ? this.dept(ctx, e.id).name : null,
      })),
      onboarding: {
        open: checklists.filter((c) => !c.completedAt).length,
        completedInPeriod: checklists.filter((c) => c.completedAt && c.completedAt >= ctx.start && c.completedAt < ctx.end).length,
        overdueItems: checklists.filter((c) => !c.completedAt).reduce((n, c) => n + c.items.length, 0),
      },
    };
  }

  private async attendanceSection(ctx: Ctx): Promise<NonNullable<MisReport['attendance']>> {
    const from = ctx.from <= ctx.asOf ? ctx.from : ctx.asOf;
    const emps = this.activeEmps(ctx);
    const empIds = emps.map((e) => e.id);
    const [dayCtx, leave, records] = await Promise.all([
      this.attendance.context(from, ctx.asOf),
      this.calendar.approvedLeave(empIds, from, ctx.asOf),
      this.prisma.attendanceRecord.findMany({ where: { employeeId: { in: empIds }, date: { gte: dateOnly(from), lte: dateOnly(ctx.asOf) } } }),
    ]);
    const recs = new Map(records.map((r) => [`${r.employeeId}|${isoDate(r.date)}`, r]));
    const dates = eachDate(from, ctx.asOf);
    const perEmp = new Map<string, AttendanceDay[]>();
    for (const e of emps) {
      const joined = isoDate(e.dateOfJoining);
      perEmp.set(e.id, dates.filter((d) => d >= joined).map((d) => this.attendance.buildDay(d, recs.get(`${e.id}|${d}`) ?? null, dayCtx, leave.get(e.id)?.get(d))));
    }
    const all = [...perEmp.values()].flat();
    const total = summarise(all);
    const snap = emps.map((e) => ({ day: perEmp.get(e.id)!.find((d) => d.date === ctx.asOf), rec: recs.get(`${e.id}|${ctx.asOf}`) })).filter((x) => x.day);
    const st = (...s: AttendanceDay['status'][]) => snap.filter((x) => s.includes(x.day!.status)).length;
    const trend = dates
      .filter((d) => !dayCtx.holidays.has(d) && all.some((x) => x.date === d && x.status !== 'WEEK_OFF'))
      .slice(-31)
      .map((d) => {
        const days = all.filter((x) => x.date === d);
        const c = (...s: AttendanceDay['status'][]) => days.filter((x) => s.includes(x.status)).length;
        return { date: d, present: c('PRESENT', 'WORKING', 'MISSED_CHECKOUT', 'HALF_DAY', 'SHORT'), onLeave: c('ON_LEAVE', 'HALF_DAY_LEAVE'), absent: c('ABSENT', 'NOT_MARKED') };
      });
    return {
      date: ctx.asOf,
      snapshot: {
        expected: snap.filter((x) => !['HOLIDAY', 'WEEK_OFF', 'UPCOMING'].includes(x.day!.status)).length,
        present: st('PRESENT', 'WORKING', 'MISSED_CHECKOUT', 'HALF_DAY', 'SHORT'),
        late: snap.filter((x) => x.day!.isLate).length,
        onLeave: st('ON_LEAVE', 'HALF_DAY_LEAVE'),
        notMarked: st('NOT_MARKED', 'ABSENT'),
        missedCheckout: st('MISSED_CHECKOUT'),
        workFromHome: snap.filter((x) => x.rec?.checkInAt && x.rec.workMode === 'REMOTE').length,
      },
      period: { attendancePercent: total.attendancePercent, lateMarks: total.late, absentDays: total.absent, leaveDays: total.onLeave },
      byDepartment: this.byDept(ctx, emps.map((e) => ({ empId: e.id, v: perEmp.get(e.id)! }))).map((g) => {
        const s = summarise(g.values.flat());
        return { ...g.dept, attendancePercent: s.attendancePercent, lateMarks: s.late, absentDays: s.absent };
      }),
      trend,
    };
  }

  private async leave(ctx: Ctx): Promise<NonNullable<MisReport['leave']>> {
    const [requests, pending, leaveDays, working] = await Promise.all([
      this.prisma.leaveRequest.findMany({
        where: { ...this.scoped(ctx), startDate: { lte: dateOnly(ctx.to) }, endDate: { gte: dateOnly(ctx.from) } },
        select: { employeeId: true, status: true },
      }),
      this.prisma.leaveRequest.count({ where: { ...this.scoped(ctx), status: 'PENDING' } }),
      this.calendar.approvedLeave(ctx.ids, ctx.from, ctx.to),
      this.calendar.workingDates(ctx.from, ctx.to),
    ]);
    const workSet = new Set(working);
    const taken: { empId: string; type: string; days: number }[] = [];
    for (const [empId, m] of leaveDays) {
      for (const [d, l] of m) if (workSet.has(d)) taken.push({ empId, type: l.typeName, days: l.halfDay ? 0.5 : 1 });
    }
    const byType = new Map<string, number>();
    taken.forEach((t) => byType.set(t.type, (byType.get(t.type) ?? 0) + t.days));
    const deptDays = this.byDept(ctx, taken.map((t) => ({ empId: t.empId, v: t.days })));
    const deptReqs = this.byDept(ctx, requests.filter((r) => r.status !== 'CANCELLED').map((r) => ({ empId: r.employeeId, v: 1 })));
    const keys = new Map<string, DeptRow>();
    [...deptDays, ...deptReqs].forEach((g) => keys.set(g.dept.id ?? '', g.dept));
    return {
      pending,
      approved: requests.filter((r) => r.status === 'APPROVED').length,
      rejected: requests.filter((r) => r.status === 'REJECTED').length,
      daysTaken: round1(taken.reduce((n, t) => n + t.days, 0)),
      byType: [...byType].map(([n, days]) => ({ name: n, days: round1(days) })).sort((a, b) => b.days - a.days),
      byDepartment: [...keys.values()].sort((a, b) => a.name.localeCompare(b.name)).map((d) => ({
        ...d,
        days: round1((deptDays.find((g) => g.dept.id === d.id)?.values ?? []).reduce((a, b) => a + b, 0)),
        requests: deptReqs.find((g) => g.dept.id === d.id)?.values.length ?? 0,
      })),
    };
  }

  private async tasks(ctx: Ctx): Promise<NonNullable<MisReport['tasks']>> {
    const tasks = await this.prisma.task.findMany({
      where: {
        ...this.scoped(ctx, 'ownerId'),
        OR: [{ status: { in: OPEN } }, { completedAt: this.inPeriod(ctx) }, { createdAt: this.inPeriod(ctx) }],
      },
      include: {
        owner: { select: { firstName: true, lastName: true } },
        project: { select: { code: true } },
        updates: { where: { date: dateOnly(ctx.asOf) }, select: { id: true } },
      },
    });
    const isOpen = (t: (typeof tasks)[number]) => OPEN.includes(t.status);
    const overdue = (t: (typeof tasks)[number]) => isOpen(t) && !!t.dueDate && isoDate(t.dueDate) < ctx.today;
    const done = tasks.filter((t) => t.status === 'COMPLETED' && t.completedAt && t.completedAt >= ctx.start && t.completedAt < ctx.end);
    const row = (t: (typeof tasks)[number]): MisTaskRow => ({
      id: t.id, number: t.number, title: t.title, owner: name(t.owner), dueDate: t.dueDate ? isoDate(t.dueDate) : null, priority: t.priority, status: t.status, project: t.project?.code ?? null,
    });
    const workingAsOf = (await this.calendar.workingDates(ctx.asOf, ctx.asOf)).length > 0;
    const noUpdate = workingAsOf ? tasks.filter((t) => (t.status === 'IN_PROGRESS' || t.status === 'BLOCKED') && !t.updates.length) : [];
    const byStatus: Partial<Record<TaskStatus, number>> = {};
    for (const t of tasks) if (isOpen(t) || done.includes(t)) byStatus[t.status] = (byStatus[t.status] ?? 0) + 1;
    return {
      open: tasks.filter(isOpen).length,
      assignedInPeriod: tasks.filter((t) => t.createdAt >= ctx.start && t.createdAt < ctx.end).length,
      completedInPeriod: done.length,
      completedOnTime: done.filter((t) => !t.dueDate || isoDate(t.completedAt!) <= isoDate(t.dueDate)).length,
      byStatus,
      overdue: tasks.filter(overdue).length,
      noUpdateToday: noUpdate.length,
      byDepartment: this.byDept(ctx, tasks.map((t) => ({ empId: t.ownerId, v: t }))).map((g) => ({
        ...g.dept, open: g.values.filter(isOpen).length, completed: g.values.filter((t) => done.includes(t)).length, overdue: g.values.filter(overdue).length,
      })),
      criticalOverdue: tasks.filter(overdue)
        .sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || +a.dueDate! - +b.dueDate!)
        .slice(0, 10).map(row),
      withoutUpdate: noUpdate.sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]).slice(0, 10).map(row),
    };
  }

  private async projects(ctx: Ctx): Promise<NonNullable<MisReport['projects']>> {
    const where = ctx.ids === null ? {} : {
      OR: [{ ownerId: { in: ctx.ids } }, { members: { some: { employeeId: { in: ctx.ids } } } }, { tasks: { some: { ownerId: { in: ctx.ids } } } }],
    };
    const projects = await this.prisma.project.findMany({
      where,
      include: {
        owner: { select: { firstName: true, lastName: true } },
        milestones: { select: { dueDate: true, completedAt: true } },
        tasks: { select: { status: true } },
      },
      orderBy: { code: 'asc' },
    });
    const byStatus: MisProjects['byStatus'] = {};
    projects.forEach((p) => (byStatus[p.status] = (byStatus[p.status] ?? 0) + 1));
    const live = projects.filter((p) => ['PLANNED', 'ACTIVE', 'ON_HOLD'].includes(p.status));
    const updates = await this.prisma.taskUpdate.findMany({
      where: {
        date: this.periodDates(ctx), blockers: { not: null }, NOT: { blockers: '' },
        task: { status: { in: OPEN }, ...this.scoped(ctx, 'ownerId') },
      },
      include: { task: { include: { project: { select: { code: true } }, owner: { select: { firstName: true, lastName: true } } } } },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    });
    const seen = new Set<string>();
    const blockers = updates.filter((u) => !seen.has(u.taskId) && seen.add(u.taskId)).slice(0, 15).map((u) => ({
      taskId: u.taskId, taskNumber: u.task.number, task: u.task.title, project: u.task.project?.code ?? null, owner: name(u.task.owner), blocker: u.blockers!, date: isoDate(u.date),
    }));
    return {
      active: projects.filter((p) => p.status === 'ACTIVE').length,
      byStatus,
      list: live.map((p) => {
        const counted = p.tasks.filter((t) => t.status !== 'CANCELLED');
        return {
          id: p.id, code: p.code, name: p.name, status: p.status,
          percent: counted.length ? Math.round((counted.filter((t) => t.status === 'COMPLETED').length / counted.length) * 100) : 0,
          milestonesDone: p.milestones.filter((m) => m.completedAt).length,
          milestonesTotal: p.milestones.length,
          delayedMilestones: p.milestones.filter((m) => !m.completedAt && m.dueDate && isoDate(m.dueDate) < ctx.today).length,
          blockedTasks: p.tasks.filter((t) => t.status === 'BLOCKED').length,
          owner: p.owner ? name(p.owner) : null,
        };
      }),
      blockers,
    };
  }

  private async kpi(ctx: Ctx): Promise<NonNullable<MisReport['kpi']>> {
    const kpis = await this.prisma.employeeKpi.findMany({
      where: { ...this.scoped(ctx), periodStart: { lte: dateOnly(ctx.to) }, periodEnd: { gte: dateOnly(ctx.from) } },
      include: { updates: { where: { date: { lte: dateOnly(ctx.to) } }, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], take: 1 } },
    });
    const updatesInPeriod = await this.prisma.kpiUpdate.count({ where: { date: this.periodDates(ctx), kpi: this.scoped(ctx) } });
    const scored = kpis.map((k) => {
      const actual = k.updates[0] ? Number(k.updates[0].value) : null;
      return { empId: k.employeeId, weightage: k.weightage, percent: kpiPercent(k.direction, Number(k.target), actual), actual };
    });
    const perEmp = new Map<string, typeof scored>();
    scored.forEach((s) => perEmp.set(s.empId, [...(perEmp.get(s.empId) ?? []), s]));
    const empScores = [...perEmp].map(([empId, list]) => ({ empId, v: weightedKpiScore(list) }));
    const valid = (xs: (number | null)[]) => xs.filter((x): x is number => x !== null);
    return {
      assigned: kpis.length,
      withProgress: scored.filter((s) => s.actual !== null).length,
      achieved: scored.filter((s) => (s.percent ?? 0) >= 100).length,
      pending: scored.filter((s) => (s.percent ?? 0) < 100).length,
      averageScore: avg(valid(empScores.map((e) => e.v))),
      updatesInPeriod,
      byDepartment: this.byDept(ctx, empScores).map((g) => ({ ...g.dept, people: g.values.length, averageScore: avg(valid(g.values)) })),
    };
  }

  private async performance(ctx: Ctx): Promise<NonNullable<MisReport['performance']>> {
    const reviews = await this.prisma.performanceReview.findMany({
      where: {
        ...this.scoped(ctx),
        ...(ctx.user.employeeId ? { NOT: { employeeId: ctx.user.employeeId } } : {}),
        periodStart: { lte: dateOnly(ctx.to) }, periodEnd: { gte: dateOnly(ctx.from) },
      },
      select: { employeeId: true, status: true, rating: true, dueDate: true },
    });
    const byStatus: NonNullable<MisReport['performance']>['byStatus'] = {};
    reviews.forEach((r) => (byStatus[r.status] = (byStatus[r.status] ?? 0) + 1));
    const shared = reviews.filter((r) => r.status !== 'DRAFT');
    const ratings = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 } as NonNullable<MisReport['performance']>['ratings'];
    shared.forEach((r) => { if (r.rating) ratings[String(r.rating) as keyof typeof ratings]++; });
    return {
      byStatus,
      overdueDrafts: reviews.filter((r) => r.status === 'DRAFT' && r.dueDate && isoDate(r.dueDate) < ctx.today).length,
      feedbackCompletion: reviews.length ? Math.round((shared.length / reviews.length) * 100) : null,
      ratings,
      byDepartment: this.byDept(ctx, reviews.map((r) => ({ empId: r.employeeId, v: r }))).map((g) => ({
        ...g.dept,
        reviews: g.values.length,
        shared: g.values.filter((r) => r.status !== 'DRAFT').length,
        averageRating: avg(g.values.filter((r) => r.status !== 'DRAFT' && r.rating).map((r) => r.rating!)),
      })),
    };
  }

  private async achievements(ctx: Ctx): Promise<NonNullable<MisReport['achievements']>> {
    const [approved, pendingReview] = await Promise.all([
      this.prisma.achievement.findMany({
        where: { ...this.scoped(ctx), status: 'APPROVED', date: this.periodDates(ctx) },
        include: { employee: { select: { firstName: true, lastName: true, departmentId: true } } },
        orderBy: { date: 'desc' },
      }),
      this.prisma.achievement.count({ where: { ...this.scoped(ctx), status: 'PENDING' } }),
    ]);
    const byCategory: NonNullable<MisReport['achievements']>['byCategory'] = {};
    approved.forEach((a) => (byCategory[a.category] = (byCategory[a.category] ?? 0) + 1));
    return {
      approvedInPeriod: approved.length,
      pendingReview,
      byCategory,
      byDepartment: this.byDept(ctx, approved.map((a) => ({ empId: a.employeeId, v: 1 }))).map((g) => ({ ...g.dept, count: g.values.length })),
      recent: approved.slice(0, 10).map((a) => ({
        id: a.id, title: a.title, employee: name(a.employee), department: this.dept(ctx, a.employeeId).id ? this.dept(ctx, a.employeeId).name : null, date: isoDate(a.date), category: a.category,
      })),
    };
  }
}
