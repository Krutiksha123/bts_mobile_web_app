import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, type OnApplicationBootstrap } from '@nestjs/common';
import type { Prisma, ReportRun, ReportSchedule } from '@prisma/client';
import {
  hasPermission, MIS_SECTIONS, REPORT_FREQUENCY_LABELS, widestScope,
  type MisReport, type MisSection, type ReportFrequency, type ReportRecipientOption, type ReportRunDetailDto, type ReportRunDto, type ReportScheduleDto, type Role, type Weekday,
} from '@bts/shared';
import { WorkCalendarService } from '../attendance/work-calendar.service';
import { AuditService } from '../audit/audit.service';
import type { RequestUser } from '../common/request-user';
import { addDays, dayOfWeek, hhmmToMinutes, isoDate, localDate, localTime, dateOnly, zonedToUtc } from '../common/time/tz';
import { MailService } from '../notifications/mail.service';
import { NotificationsService } from '../notifications/notifications.module';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import type { ReportScheduleInput, UpdateReportScheduleInput } from './mis.dto';
import { MisService } from './mis.service';
import { layoutReport } from './report-layout';
import { toEmailHtml, toExcel, toPdf } from './report-export';

const WEB_URL = (process.env.WEB_URL ?? (process.env.CORS_ORIGINS ?? 'http://localhost:5173').split(',')[0]).trim().replace(/\/$/, '');
const userInclude = { roles: true, employee: { select: { id: true, firstName: true, lastName: true, employeeCode: true } } } as const;
type UserRow = Prisma.UserGetPayload<{ include: typeof userInclude }>;

/** Default sections per frequency, from the scope's suggested report content. */
export const DEFAULT_SECTIONS: Record<ReportFrequency, MisSection[]> = {
  DAILY: ['attendance', 'tasks', 'projects'],
  WEEKLY: ['attendance', 'leave', 'tasks', 'projects', 'kpi', 'achievements'],
  MONTHLY: [...MIS_SECTIONS],
};

function asRequestUser(u: UserRow): RequestUser {
  const roles = u.roles.map((r) => r.role as Role);
  return { userId: u.id, email: u.email, employeeId: u.employee?.id ?? null, roles, scope: widestScope(roles) };
}

/** Scheduled Director reports: configuration, generation for each recipient, delivery and history. */
@Injectable()
export class ReportsService implements OnApplicationBootstrap {
  private readonly log = new Logger('Reports');

  constructor(
    private readonly prisma: PrismaService,
    private readonly mis: MisService,
    private readonly calendar: WorkCalendarService,
    private readonly settings: SettingsService,
    private readonly mail: MailService,
    private readonly notify: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  async onApplicationBootstrap() {
    await this.ensureDefaults().catch((e) => this.log.error('Could not create default report schedules', e as Error));
  }

  // ---------------------------------------------------------------- schedules

  async recipients(): Promise<ReportRecipientOption[]> {
    const users = await this.prisma.user.findMany({ where: { isActive: true }, include: userInclude, orderBy: { email: 'asc' } });
    return users
      .filter((u) => hasPermission(u.roles.map((r) => r.role as Role), 'reports.view'))
      .map((u) => ({
        id: u.id, email: u.email, roles: u.roles.map((r) => r.role),
        fullName: u.employee ? `${u.employee.firstName} ${u.employee.lastName}` : u.email, employeeCode: u.employee?.employeeCode ?? '',
      }));
  }

  async listSchedules(): Promise<ReportScheduleDto[]> {
    const rows = await this.prisma.reportSchedule.findMany({ orderBy: [{ frequency: 'asc' }, { name: 'asc' }] });
    const users = await this.prisma.user.findMany({ where: { id: { in: rows.flatMap((r) => r.recipientUserIds) } }, include: userInclude });
    const tz = await this.calendar.timezone();
    return Promise.all(rows.map((r) => this.toScheduleDto(r, users, tz)));
  }

  private async toScheduleDto(r: ReportSchedule, users: UserRow[], tz: string): Promise<ReportScheduleDto> {
    const next = r.isActive ? await this.nextRunAt(r, tz) : null;
    return {
      id: r.id, name: r.name, frequency: r.frequency, time: r.time, weekday: (r.weekday as Weekday) ?? null, dayOfMonth: r.dayOfMonth,
      sections: r.sections.filter((s): s is MisSection => (MIS_SECTIONS as readonly string[]).includes(s)),
      recipients: r.recipientUserIds.map((id) => users.find((u) => u.id === id)).filter((u): u is UserRow => !!u).map((u) => ({
        id: u.id, email: u.email, fullName: u.employee ? `${u.employee.firstName} ${u.employee.lastName}` : u.email, employeeCode: u.employee?.employeeCode ?? '',
      })),
      attachExcel: r.attachExcel, attachPdf: r.attachPdf, isActive: r.isActive, lastPeriod: r.lastPeriod,
      nextRunAt: next?.toISOString() ?? null, updatedAt: r.updatedAt.toISOString(),
    };
  }

  private async checkRecipients(ids: string[]) {
    const ok = new Set((await this.recipients()).map((r) => r.id));
    const bad = ids.filter((id) => !ok.has(id));
    if (bad.length) throw new BadRequestException('Recipients must be active users who can view reports.');
  }

  private normalise(dto: Partial<ReportScheduleInput>, frequency: ReportFrequency) {
    return {
      ...dto,
      weekday: frequency === 'WEEKLY' ? (dto.weekday ?? 'MON') : null,
      dayOfMonth: frequency === 'MONTHLY' ? (dto.dayOfMonth ?? 1) : null,
      ...(dto.recipientUserIds ? { recipientUserIds: [...new Set(dto.recipientUserIds)] } : {}),
    };
  }

  async createSchedule(user: RequestUser, dto: ReportScheduleInput): Promise<ReportScheduleDto> {
    await this.checkRecipients(dto.recipientUserIds);
    const r = await this.prisma.reportSchedule.create({ data: this.normalise(dto, dto.frequency) as Prisma.ReportScheduleCreateInput });
    await this.audit.log({ actorId: user.userId, action: 'report_schedule.create', entity: 'ReportSchedule', entityId: r.id, after: r });
    return (await this.listSchedules()).find((s) => s.id === r.id)!;
  }

  async updateSchedule(user: RequestUser, id: string, dto: UpdateReportScheduleInput): Promise<ReportScheduleDto> {
    const before = await this.prisma.reportSchedule.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('Report schedule not found');
    if (dto.recipientUserIds) await this.checkRecipients(dto.recipientUserIds);
    const frequency = dto.frequency ?? before.frequency;
    const data = this.normalise({ weekday: before.weekday as Weekday, dayOfMonth: before.dayOfMonth, ...dto }, frequency);
    // A new frequency starts a new run cycle.
    const r = await this.prisma.reportSchedule.update({ where: { id }, data: { ...data, ...(frequency !== before.frequency ? { lastPeriod: null } : {}) } as Prisma.ReportScheduleUpdateInput });
    await this.audit.log({ actorId: user.userId, action: 'report_schedule.update', entity: 'ReportSchedule', entityId: id, before, after: r });
    return (await this.listSchedules()).find((s) => s.id === id)!;
  }

  async removeSchedule(user: RequestUser, id: string) {
    const before = await this.prisma.reportSchedule.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('Report schedule not found');
    await this.prisma.reportSchedule.delete({ where: { id } });
    await this.audit.log({ actorId: user.userId, action: 'report_schedule.delete', entity: 'ReportSchedule', entityId: id, before });
  }

  // ---------------------------------------------------------------- timing

  /** The reporting period a run on `today` covers. */
  async periodFor(frequency: ReportFrequency, today: string): Promise<{ start: string; end: string }> {
    if (frequency === 'DAILY') {
      // The last working day before today (Monday's report covers Friday).
      for (let d = addDays(today, -1), i = 0; i < 14; d = addDays(d, -1), i++) {
        if ((await this.calendar.workingDates(d, d)).length) return { start: d, end: d };
      }
      return { start: addDays(today, -1), end: addDays(today, -1) };
    }
    if (frequency === 'WEEKLY') {
      // The last full Monday–Sunday week before today.
      const idx = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'].indexOf(dayOfWeek(today));
      const thisMonday = addDays(today, -idx);
      return { start: addDays(thisMonday, -7), end: addDays(thisMonday, -1) };
    }
    const firstThis = `${today.slice(0, 7)}-01`;
    const end = addDays(firstThis, -1);
    return { start: `${end.slice(0, 7)}-01`, end };
  }

  /** Does the schedule run on this date? Daily reports skip week offs and holidays. */
  private async runsOn(s: Pick<ReportSchedule, 'frequency' | 'weekday' | 'dayOfMonth'>, date: string) {
    if (s.frequency === 'DAILY') return (await this.calendar.workingDates(date, date)).length > 0;
    if (s.frequency === 'WEEKLY') return dayOfWeek(date) === (s.weekday ?? 'MON');
    return Number(date.slice(8, 10)) === (s.dayOfMonth ?? 1);
  }

  private async nextRunAt(s: ReportSchedule, tz: string, now = new Date()): Promise<Date | null> {
    const today = localDate(now, tz);
    for (let i = 0; i < 62; i++) {
      const d = addDays(today, i);
      if (!(await this.runsOn(s, d))) continue;
      const at = zonedToUtc(d, s.time, tz);
      if (i === 0 && at <= now) {
        const period = await this.periodFor(s.frequency, d);
        if (s.lastPeriod === period.start) continue;
      }
      return at;
    }
    return null;
  }

  /** Called by the job runner every 10 minutes. Returns the number of reports generated. */
  async runDue(now = new Date()): Promise<number> {
    const tz = await this.calendar.timezone();
    const today = localDate(now, tz);
    const minutes = hhmmToMinutes(localTime(now, tz));
    let n = 0;
    for (const s of await this.prisma.reportSchedule.findMany({ where: { isActive: true } })) {
      if (minutes < hhmmToMinutes(s.time) || !(await this.runsOn(s, today))) continue;
      const period = await this.periodFor(s.frequency, today);
      if (s.lastPeriod === period.start) continue;
      // Claim the period first so two API instances never send twice.
      const claimed = await this.prisma.reportSchedule.updateMany({
        where: { id: s.id, OR: [{ lastPeriod: null }, { lastPeriod: { not: period.start } }] },
        data: { lastPeriod: period.start },
      });
      if (!claimed.count) continue;
      n += await this.generate(s, period);
    }
    return n;
  }

  /** "Send now": generate the schedule for its most recent period, whatever the time. */
  async runNow(user: RequestUser, id: string): Promise<{ generated: number; period: { start: string; end: string } }> {
    const s = await this.prisma.reportSchedule.findUnique({ where: { id } });
    if (!s) throw new NotFoundException('Report schedule not found');
    const period = await this.periodFor(s.frequency, await this.calendar.today());
    const generated = await this.generate(s, period);
    // Counts as this period's run, so the scheduler does not send it a second time.
    if (generated) await this.prisma.reportSchedule.update({ where: { id }, data: { lastPeriod: period.start } });
    await this.audit.log({ actorId: user.userId, action: 'report_schedule.run', entity: 'ReportSchedule', entityId: id, after: { period, generated } });
    return { generated, period };
  }

  /** One run per recipient, each built with that recipient's own access. */
  private async generate(s: ReportSchedule, period: { start: string; end: string }): Promise<number> {
    const users = await this.prisma.user.findMany({ where: { id: { in: s.recipientUserIds }, isActive: true }, include: userInclude });
    let n = 0;
    for (const u of users) {
      const ru = asRequestUser(u);
      if (!hasPermission(ru.roles, 'reports.view')) continue;
      try {
        const report = await this.mis.build(ru, { from: period.start, to: period.end, sections: s.sections as MisSection[] });
        const run = await this.prisma.reportRun.create({
          data: {
            scheduleId: s.id, name: s.name, frequency: s.frequency, userId: u.id,
            periodStart: dateOnly(period.start), periodEnd: dateOnly(period.end), data: report as unknown as Prisma.InputJsonValue,
          },
        });
        const emailStatus = await this.deliver(s, run, report, u.email);
        await this.prisma.reportRun.update({ where: { id: run.id }, data: { emailStatus } });
        const critical = report.tasks?.criticalOverdue.filter((t) => t.priority === 'CRITICAL' || t.priority === 'HIGH').length ?? 0;
        await this.notify.toUsers([u.id], {
          type: 'report.ready',
          title: `${s.name} is ready`,
          body: `${period.start === period.end ? period.start : `${period.start} to ${period.end}`}${critical ? ` · ${critical} high-priority overdue task${critical === 1 ? '' : 's'}` : ''}`,
          link: `/reports/runs/${run.id}`,
        });
        n++;
      } catch (e) {
        this.log.error(`Report "${s.name}" for ${u.email} failed`, e as Error);
      }
    }
    return n;
  }

  private async deliver(s: ReportSchedule, run: ReportRun, report: MisReport, email: string): Promise<string> {
    if (!this.mail.configured) return 'not configured';
    const layout = layoutReport(report, s.name);
    const attachments = [];
    const base = `${s.name.replace(/[^\w-]+/g, '-')}-${isoDate(run.periodStart)}`;
    if (s.attachExcel) attachments.push({ filename: `${base}.xlsx`, content: await toExcel(layout), contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    if (s.attachPdf) attachments.push({ filename: `${base}.pdf`, content: await toPdf(layout), contentType: 'application/pdf' });
    const label = REPORT_FREQUENCY_LABELS[s.frequency];
    return this.mail.send(email, `${label} MIS report: ${layout.subtitle.split(' · ')[1]}`, toEmailHtml(layout, `${WEB_URL}/reports/runs/${run.id}`), attachments);
  }

  // ---------------------------------------------------------------- history

  private toRunDto(r: ReportRun & { user?: { email: string } | null }): ReportRunDto {
    return {
      id: r.id, scheduleId: r.scheduleId, name: r.name, frequency: r.frequency, periodStart: isoDate(r.periodStart), periodEnd: isoDate(r.periodEnd),
      generatedAt: r.createdAt.toISOString(), recipient: r.user?.email ?? null, emailStatus: r.emailStatus,
    };
  }

  async runs(user: RequestUser): Promise<ReportRunDto[]> {
    const rows = await this.prisma.reportRun.findMany({ where: { userId: user.userId }, orderBy: { createdAt: 'desc' }, take: 100, include: { user: { select: { email: true } } } });
    return rows.map((r) => this.toRunDto(r));
  }

  /** A run is only ever shown to the person it was generated for. */
  async run(user: RequestUser, id: string): Promise<ReportRunDetailDto> {
    const r = await this.prisma.reportRun.findUnique({ where: { id }, include: { user: { select: { email: true } } } });
    if (!r || r.userId !== user.userId) throw new NotFoundException('Report not found');
    return { ...this.toRunDto(r), report: r.data as unknown as MisReport };
  }

  async runFile(user: RequestUser, id: string, format: 'xlsx' | 'pdf') {
    if (!hasPermission(user.roles, 'reports.export')) throw new ForbiddenException('You cannot export reports.');
    const r = await this.run(user, id);
    return this.file(r.report, r.name, format);
  }

  async file(report: MisReport, title: string, format: 'xlsx' | 'pdf') {
    const layout = layoutReport(report, title);
    const base = `${title.replace(/[^\w-]+/g, '-')}-${report.periodStart}`;
    return format === 'pdf'
      ? { name: `${base}.pdf`, type: 'application/pdf', data: await toPdf(layout) }
      : { name: `${base}.xlsx`, type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', data: await toExcel(layout) };
  }

  /** Creates the three default Director schedules if none exist (times from the reports.schedule setting). */
  async ensureDefaults() {
    if (await this.prisma.reportSchedule.count()) return;
    const times = await this.settings.get('reports.schedule');
    const directors = await this.prisma.user.findMany({ where: { isActive: true, roles: { some: { role: 'DIRECTOR' } } }, select: { id: true } });
    const ids = directors.map((d) => d.id);
    const [wDay, wTime] = times.weekly.split(' ');
    const [mDay, mTime] = times.monthly.split(' ');
    await this.prisma.reportSchedule.createMany({
      data: [
        { name: 'Daily Director report', frequency: 'DAILY', time: times.daily, sections: DEFAULT_SECTIONS.DAILY, recipientUserIds: ids, attachExcel: false, attachPdf: false },
        { name: 'Weekly Director report', frequency: 'WEEKLY', time: wTime, weekday: wDay, sections: DEFAULT_SECTIONS.WEEKLY, recipientUserIds: ids },
        { name: 'Monthly MIS pack', frequency: 'MONTHLY', time: mTime, dayOfMonth: Number(mDay), sections: DEFAULT_SECTIONS.MONTHLY, recipientUserIds: ids },
      ],
    });
  }
}
