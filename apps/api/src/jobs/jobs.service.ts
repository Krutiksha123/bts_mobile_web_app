import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { WorkCalendarService } from '../attendance/work-calendar.service';
import { dateOnly, hhmmToMinutes, localTime } from '../common/time/tz';
import { LeaveService } from '../leave/leave.service';
import { NotificationsService } from '../notifications/notifications.module';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';

/**
 * Scheduled automation from scope doc sections 7 and 10. Runs inside the API
 * process; set JOBS_ENABLED=false to turn it off (tests do this).
 * A dedicated job queue can replace this when report generation arrives.
 */
@Injectable()
export class JobsService {
  private readonly log = new Logger('Jobs');
  private readonly enabled = process.env.JOBS_ENABLED !== 'false';

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly calendar: WorkCalendarService,
    private readonly leave: LeaveService,
    private readonly notify: NotificationsService,
  ) {}

  @Cron(CronExpression.EVERY_10_MINUTES)
  async tick() {
    if (!this.enabled) return;
    try {
      const sent = await this.attendanceReminders();
      const escalated = await this.leave.escalateOverdue();
      if (sent || escalated) this.log.log(`attendance reminders: ${sent}, leave escalations: ${escalated}`);
    } catch (e) {
      this.log.error('Scheduled job failed', e as Error);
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
}
