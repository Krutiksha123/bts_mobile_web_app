import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { WorkCalendarService } from '../attendance/work-calendar.service';
import { dateOnly, hhmmToMinutes, localTime } from '../common/time/tz';
import { LeaveService } from '../leave/leave.service';
import { ReportsService } from '../mis/reports.service';
import { OnboardingService } from '../onboarding/onboarding.service';
import { PerformanceService } from '../performance/performance.service';
import { NotificationsService } from '../notifications/notifications.module';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';

/**
 * Scheduled automation from scope doc sections 7 and 10. Runs inside the API
 * process; set JOBS_ENABLED=false to turn it off (tests do this).
 * A dedicated job queue can replace this if report generation grows heavy.
 */
@Injectable()
export class JobsService {
  private readonly log = new Logger('Jobs');
  readonly enabled = process.env.JOBS_ENABLED !== 'false';
  /** For the health check: when the scheduler last finished, and whether that run failed. */
  readonly status: { lastRunAt: string | null; lastError: string | null } = { lastRunAt: null, lastError: null };

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly calendar: WorkCalendarService,
    private readonly leave: LeaveService,
    private readonly notify: NotificationsService,
    private readonly reviews: PerformanceService,
    private readonly onboarding: OnboardingService,
    private readonly reports: ReportsService,
  ) {}

  @Cron(CronExpression.EVERY_10_MINUTES)
  async tick() {
    if (!this.enabled) return;
    try {
      const sent = await this.attendanceReminders();
      const escalated = await this.leave.escalateOverdue();
      const updates = await this.dailyUpdateReminders();
      const overdue = await this.overdueTaskAlerts();
      const reviewsDue = await this.reviews.dueReminders();
      const onboarding = await this.onboarding.overdueAlerts();
      const reports = await this.reports.runDue();
      if (sent || escalated || updates || overdue || reviewsDue || onboarding || reports) {
        this.log.log(
          `attendance reminders: ${sent}, leave escalations: ${escalated}, update reminders: ${updates}, overdue alerts: ${overdue}, review reminders: ${reviewsDue}, onboarding alerts: ${onboarding}, MIS reports: ${reports}`,
        );
      }
      this.status.lastError = null;
    } catch (e) {
      this.status.lastError = (e as Error).message;
      this.log.error('Scheduled job failed', e as Error);
    } finally {
      this.status.lastRunAt = new Date().toISOString();
    }
  }

  /**
   * After attendance.reminderTime on a working day, remind every active employee
   * who has not checked in and is not on full-day leave. Once per person per day.
   */
  async attendanceReminders(now = new Date()): Promise<number> {
    const tz = await this.calendar.timezone();
    const reminderAt = await this.settings.get('attendance.reminderTime');
    if (hhmmToMinutes(localTime(now, tz)) < hhmmToMinutes(reminderAt)) return 0;
    const today = await this.calendar.today();
    if (!(await this.calendar.workingDates(today, today)).length) return 0;

    const startOfDay = new Date(now.getTime() - 24 * 3_600_000);
    const emps = await this.prisma.employee.findMany({
      where: {
        status: 'ACTIVE',
        userId: { not: null },
        dateOfJoining: { lte: dateOnly(today) },
        attendance: { none: { date: dateOnly(today), checkInAt: { not: null } } },
      },
      select: { id: true, userId: true },
    });
    const leave = await this.calendar.approvedLeave(emps.map((e) => e.id), today, today);
    const already = await this.prisma.notification.findMany({
      where: { type: 'attendance.reminder', createdAt: { gte: startOfDay }, body: today },
      select: { userId: true },
    });
    const done = new Set(already.map((n) => n.userId));
    const targets = emps.filter((e) => {
      const l = leave.get(e.id)?.get(today);
      return !(l && !l.halfDay) && !done.has(e.userId!);
    });
    await this.notify.toUsers(targets.map((e) => e.userId), {
      type: 'attendance.reminder',
      title: 'You have not checked in yet today',
      body: today,
      link: '/attendance',
    });
    return targets.length;
  }

  /**
   * After tasks.dailyUpdateCutoff on a working day, remind owners of in-progress or
   * blocked tasks who have posted no daily update today. Skips people on full-day leave.
   */
  async dailyUpdateReminders(now = new Date()): Promise<number> {
    const tz = await this.calendar.timezone();
    const cutoff = await this.settings.get('tasks.dailyUpdateCutoff');
    if (hhmmToMinutes(localTime(now, tz)) < hhmmToMinutes(cutoff)) return 0;
    const today = await this.calendar.today();
    if (!(await this.calendar.workingDates(today, today)).length) return 0;

    const emps = await this.prisma.employee.findMany({
      where: {
        status: 'ACTIVE',
        userId: { not: null },
        tasksOwned: { some: { status: { in: ['IN_PROGRESS', 'BLOCKED'] } } },
        taskUpdates: { none: { date: dateOnly(today) } },
      },
      select: { id: true, userId: true },
    });
    if (!emps.length) return 0;
    const leave = await this.calendar.approvedLeave(emps.map((e) => e.id), today, today);
    const already = await this.prisma.notification.findMany({
      where: { type: 'task.updateReminder', createdAt: { gte: new Date(now.getTime() - 24 * 3_600_000) }, body: today },
      select: { userId: true },
    });
    const done = new Set(already.map((n) => n.userId));
    const targets = emps.filter((e) => {
      const l = leave.get(e.id)?.get(today);
      return !(l && !l.halfDay) && !done.has(e.userId!);
    });
    await this.notify.toUsers(targets.map((e) => e.userId), {
      type: 'task.updateReminder',
      title: 'Please post your daily task update',
      body: today,
      link: '/tasks',
    });
    return targets.length;
  }

  /** Once a day per task, tell the owner and the assigner about open tasks past their due date. */
  async overdueTaskAlerts(): Promise<number> {
    const today = await this.calendar.today();
    if (!(await this.calendar.workingDates(today, today)).length) return 0;
    const day = dateOnly(today);
    const tasks = await this.prisma.task.findMany({
      where: {
        status: { in: ['NOT_STARTED', 'IN_PROGRESS', 'BLOCKED', 'SUBMITTED'] },
        dueDate: { lt: day },
        OR: [{ lastOverdueAlertOn: null }, { lastOverdueAlertOn: { lt: day } }],
      },
      select: { id: true, number: true, title: true, ownerId: true, createdById: true, dueDate: true },
      take: 500,
    });
    for (const t of tasks) {
      await this.notify.toEmployees([t.ownerId, t.createdById !== t.ownerId ? t.createdById : null], {
        type: 'task.overdue',
        title: `Task #${t.number} is overdue`,
        body: `${t.title} (due ${t.dueDate!.toISOString().slice(0, 10)})`,
        link: `/tasks/${t.id}`,
      });
      await this.prisma.task.update({ where: { id: t.id }, data: { lastOverdueAlertOn: day } });
    }
    return tasks.length;
  }
}
