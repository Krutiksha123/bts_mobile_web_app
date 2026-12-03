import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { AttendanceRecord } from '@prisma/client';
import {
  hasPermission,
  type AttendanceDay, type AttendanceMonth, type CorrectionDto, type DayStatus, type RegisterRow, type TodayAttendance, type WorkMode,
} from '@bts/shared';
import { AccessService } from '../access/access.service';
import { AuditService } from '../audit/audit.service';
import type { RequestUser } from '../common/request-user';
import { addDays, dateOnly, dayOfWeek, eachDate, hhmmToMinutes, isoDate, localDate, localTime, monthRange, zonedToUtc } from '../common/time/tz';
import { NotificationsService } from '../notifications/notifications.module';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { CheckInDto, CreateCorrectionDto, CorrectionListQuery, DecisionDto } from './attendance.dto';
import { WorkCalendarService, type LeaveOnDay } from './work-calendar.service';

/** How far back an employee may ask for an attendance correction. ASSUMPTION, see docs/ASSUMPTIONS.md. */
export const CORRECTION_WINDOW_DAYS = 30;

interface Shift { start: string; end: string; graceMinutes: number; minHalfDayHours: number; minFullDayHours: number }

interface DayContext {
  today: string;
  tz: string;
  shift: Shift;
  weekOff: Set<string>;
  holidays: Map<string, string>;
}

const empName = { select: { id: true, firstName: true, lastName: true, employeeCode: true } } as const;

@Injectable()
export class AttendanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly calendar: WorkCalendarService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly notify: NotificationsService,
  ) {}

  // ---------------------------------------------------------------- check in/out

  async checkIn(user: RequestUser, dto: CheckInDto, source: 'APP' | 'WEB'): Promise<AttendanceDay> {
    const emp = await this.selfEmployee(user);
    const [tz, shift, capture] = await Promise.all([
      this.calendar.timezone(), this.shift(), this.settings.get('attendance.capture'),
    ]);
    const now = new Date();
    const today = localDate(now, tz);
    const workMode: WorkMode = dto.workMode ?? emp.workMode;
    if (workMode === 'REMOTE' && !capture.allowWorkFromHome) {
      throw new BadRequestException('Work from home is not enabled. Please check in as Office or Site.');
    }
    const leave = (await this.calendar.approvedLeave([emp.id], today, today)).get(emp.id)?.get(today);
    if (leave && !leave.halfDay) throw new BadRequestException(`You are on approved ${leave.typeName} today. Cancel the leave first if you are working.`);

    const existing = await this.prisma.attendanceRecord.findUnique({ where: { employeeId_date: { employeeId: emp.id, date: dateOnly(today) } } });
    if (existing?.checkInAt) throw new ConflictException(`You already checked in at ${localTime(existing.checkInAt, tz)}.`);

    const isLate = hhmmToMinutes(localTime(now, tz)) > hhmmToMinutes(shift.start) + shift.graceMinutes;
    const rec = await this.prisma.attendanceRecord.upsert({
      where: { employeeId_date: { employeeId: emp.id, date: dateOnly(today) } },
      create: { employeeId: emp.id, date: dateOnly(today), checkInAt: now, workMode, isLate, source, note: dto.note },
      update: { checkInAt: now, workMode, isLate, source, note: dto.note },
    });
    return this.buildDay(today, rec, await this.context(today, today), undefined);
  }

  async checkOut(user: RequestUser): Promise<AttendanceDay> {
    const emp = await this.selfEmployee(user);
    const tz = await this.calendar.timezone();
    const now = new Date();
    const today = localDate(now, tz);
    const rec = await this.prisma.attendanceRecord.findUnique({ where: { employeeId_date: { employeeId: emp.id, date: dateOnly(today) } } });
    if (!rec?.checkInAt) throw new BadRequestException('You have not checked in today.');
    if (rec.checkOutAt) throw new ConflictException(`You already checked out at ${localTime(rec.checkOutAt, tz)}.`);
    const updated = await this.prisma.attendanceRecord.update({
      where: { id: rec.id },
      data: { checkOutAt: now, workedMinutes: Math.round((now.getTime() - rec.checkInAt.getTime()) / 60_000) },
    });
    return this.buildDay(today, updated, await this.context(today, today), undefined);
  }

  async todayFor(user: RequestUser): Promise<TodayAttendance> {
    const emp = await this.selfEmployee(user);
    const [today, shift, capture] = await Promise.all([this.calendar.today(), this.shift(), this.settings.get('attendance.capture')]);
    const ctx = await this.context(today, today);
    const rec = await this.prisma.attendanceRecord.findUnique({ where: { employeeId_date: { employeeId: emp.id, date: dateOnly(today) } } });
    const leave = (await this.calendar.approvedLeave([emp.id], today, today)).get(emp.id)?.get(today);
    const day = this.buildDay(today, rec, ctx, leave);
    return {
      date: today,
      isWorkingDay: !ctx.weekOff.has(dayOfWeek(today)) && !ctx.holidays.has(today),
      holidayName: ctx.holidays.get(today) ?? null,
      onLeave: !!leave && !leave.halfDay,
      record: day,
      shift: { start: shift.start, end: shift.end, graceMinutes: shift.graceMinutes },
      allowWorkFromHome: capture.allowWorkFromHome,
    };
  }

  // ---------------------------------------------------------------- views

  async month(user: RequestUser, employeeId: string, month?: string): Promise<AttendanceMonth> {
    if (!(await this.access.canSeeEmployee(user, employeeId))) throw new NotFoundException('Employee not found');
    const emp = await this.prisma.employee.findUnique({ where: { id: employeeId } });
    if (!emp) throw new NotFoundException('Employee not found');

    const today = await this.calendar.today();
    const m = month ?? today.slice(0, 7);
    const range = monthRange(m);
    const joined = isoDate(emp.dateOfJoining);
    const exited = emp.dateOfExit ? isoDate(emp.dateOfExit) : null;
    const start = range.start < joined ? joined : range.start;
    const end = exited && exited < range.end ? exited : range.end;

    const days: AttendanceDay[] = [];
    if (start <= end) {
      const [ctx, recs, leave] = await Promise.all([
        this.context(start, end),
        this.prisma.attendanceRecord.findMany({ where: { employeeId, date: { gte: dateOnly(start), lte: dateOnly(end) } } }),
        this.calendar.approvedLeave([employeeId], start, end),
      ]);
      const byDate = new Map(recs.map((r) => [isoDate(r.date), r]));
      const lv = leave.get(employeeId);
      for (const d of eachDate(start, end)) days.push(this.buildDay(d, byDate.get(d) ?? null, ctx, lv?.get(d)));
    }
    return { employeeId, month: m, days, summary: summarise(days) };
  }

  async register(user: RequestUser, date?: string, departmentId?: string): Promise<RegisterRow[]> {
    const d = date ?? (await this.calendar.today());
    const visible = await this.access.visibleEmployeeIds(user);
    const emps = await this.prisma.employee.findMany({
      where: {
        status: 'ACTIVE',
        dateOfJoining: { lte: dateOnly(d) },
        ...(visible ? { id: { in: visible } } : {}),
        ...(departmentId ? { departmentId } : {}),
      },
      include: { department: { select: { name: true } } },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
    });
    const ids = emps.map((e) => e.id);
    const [ctx, recs, leave] = await Promise.all([
      this.context(d, d),
      this.prisma.attendanceRecord.findMany({ where: { employeeId: { in: ids }, date: dateOnly(d) } }),
      this.calendar.approvedLeave(ids, d, d),
    ]);
    const byEmp = new Map(recs.map((r) => [r.employeeId, r]));
    return emps.map((e) => ({
      employee: { id: e.id, fullName: `${e.firstName} ${e.lastName}`, employeeCode: e.employeeCode, department: e.department?.name ?? null },
      day: this.buildDay(d, byEmp.get(e.id) ?? null, ctx, leave.get(e.id)?.get(d)),
    }));
  }

  // ---------------------------------------------------------------- corrections

  async createCorrection(user: RequestUser, dto: CreateCorrectionDto): Promise<CorrectionDto> {
    const emp = await this.selfEmployee(user);
    if (!dto.requestedCheckIn && !dto.requestedCheckOut) throw new BadRequestException('Give a check-in time, a check-out time or both.');
    if (dto.requestedCheckIn && dto.requestedCheckOut && dto.requestedCheckOut <= dto.requestedCheckIn) {
      throw new BadRequestException('Check-out must be after check-in.');
    }
    const today = await this.calendar.today();
    if (dto.date > today) throw new BadRequestException('You cannot correct a future date.');
    if (dto.date < addDays(today, -CORRECTION_WINDOW_DAYS)) {
      throw new BadRequestException(`Corrections can only be requested for the last ${CORRECTION_WINDOW_DAYS} days.`);
    }
    if (dto.date < isoDate(emp.dateOfJoining)) throw new BadRequestException('That date is before your joining date.');
    const pending = await this.prisma.attendanceCorrection.findFirst({ where: { employeeId: emp.id, date: dateOnly(dto.date), status: 'PENDING' } });
    if (pending) throw new ConflictException('You already have a pending correction for that date.');

    const c = await this.prisma.attendanceCorrection.create({
      data: {
        employeeId: emp.id,
        date: dateOnly(dto.date),
        requestedCheckIn: dto.requestedCheckIn ?? null,
        requestedCheckOut: dto.requestedCheckOut ?? null,
        reason: dto.reason.trim(),
        reviewerId: emp.reportingManagerId,
      },
      include: { employee: empName, reviewer: empName },
    });
    const n = {
      type: 'attendance.correction.submitted',
      title: `Attendance correction from ${emp.firstName} ${emp.lastName}`,
      body: `${dto.date}: ${[dto.requestedCheckIn && `in ${dto.requestedCheckIn}`, dto.requestedCheckOut && `out ${dto.requestedCheckOut}`].filter(Boolean).join(', ')}`,
      link: '/attendance?tab=corrections',
    };
    if (emp.reportingManagerId) await this.notify.toEmployees([emp.reportingManagerId], n);
    else await this.notify.toRole('HR_ADMIN', n);
    return toCorrectionDto(c);
  }

  async listCorrections(user: RequestUser, q: CorrectionListQuery): Promise<CorrectionDto[]> {
    let where;
    if ((q.view ?? 'mine') === 'mine') {
      if (!user.employeeId) return [];
      where = { employeeId: user.employeeId };
    } else if (hasPermission(user.roles, 'attendance.manage')) {
      // HR sees every correction, plus those with no reviewer assigned.
      where = { employeeId: { not: user.employeeId ?? undefined } };
    } else if (hasPermission(user.roles, 'attendance.review')) {
      where = { reviewerId: user.employeeId ?? '__none__' };
    } else {
      throw new ForbiddenException('You do not review attendance corrections');
    }
    const rows = await this.prisma.attendanceCorrection.findMany({
      where: { ...where, ...(q.status ? { status: q.status } : {}) },
      include: { employee: empName, reviewer: empName },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      take: 200,
    });
    return rows.map(toCorrectionDto);
  }

  async decideCorrection(user: RequestUser, id: string, dto: DecisionDto): Promise<CorrectionDto> {
    const c = await this.prisma.attendanceCorrection.findUnique({ where: { id }, include: { employee: true } });
    if (!c) throw new NotFoundException('Correction not found');
    if (c.status !== 'PENDING') throw new ConflictException('This correction has already been decided.');
    if (c.employeeId === user.employeeId) throw new ForbiddenException('You cannot review your own correction.');
    const isReviewer = !!user.employeeId && c.reviewerId === user.employeeId;
    if (!isReviewer && !hasPermission(user.roles, 'attendance.manage')) throw new ForbiddenException('You are not the reviewer for this correction.');

    const date = isoDate(c.date);
    if (dto.decision === 'APPROVE') {
      const [tz, shift] = await Promise.all([this.calendar.timezone(), this.shift()]);
      const existing = await this.prisma.attendanceRecord.findUnique({ where: { employeeId_date: { employeeId: c.employeeId, date: c.date } } });
      const checkInAt = c.requestedCheckIn ? zonedToUtc(date, c.requestedCheckIn, tz) : existing?.checkInAt ?? null;
      const checkOutAt = c.requestedCheckOut ? zonedToUtc(date, c.requestedCheckOut, tz) : existing?.checkOutAt ?? null;
      if (!checkInAt) throw new BadRequestException('There is no check-in for that day. The correction must include a check-in time.');
      if (checkOutAt && checkOutAt <= checkInAt) throw new BadRequestException('The corrected check-out would be before check-in.');
      const data = {
        checkInAt,
        checkOutAt,
        isLate: hhmmToMinutes(localTime(checkInAt, tz)) > hhmmToMinutes(shift.start) + shift.graceMinutes,
        workedMinutes: checkOutAt ? Math.round((checkOutAt.getTime() - checkInAt.getTime()) / 60_000) : null,
        source: 'CORRECTION' as const,
      };
      const before = existing;
      const rec = await this.prisma.attendanceRecord.upsert({
        where: { employeeId_date: { employeeId: c.employeeId, date: c.date } },
        create: { employeeId: c.employeeId, date: c.date, workMode: c.employee.workMode, ...data },
        update: data,
      });
      await this.audit.log({ actorId: user.userId, action: 'attendance.corrected', entity: 'attendance', entityId: rec.id, before, after: rec });
    }
    const updated = await this.prisma.attendanceCorrection.update({
      where: { id },
      data: {
        status: dto.decision === 'APPROVE' ? 'APPROVED' : 'REJECTED',
        reviewedById: user.userId,
        reviewedAt: new Date(),
        reviewNote: dto.note ?? null,
      },
      include: { employee: empName, reviewer: empName },
    });
    await this.audit.log({ actorId: user.userId, action: `attendance.correction.${dto.decision.toLowerCase()}`, entity: 'attendance_correction', entityId: id, after: { status: updated.status, note: dto.note } });
    await this.notify.toEmployees([c.employeeId], {
      type: `attendance.correction.${updated.status.toLowerCase()}`,
      title: `Attendance correction for ${date} ${updated.status === 'APPROVED' ? 'approved' : 'rejected'}`,
      body: dto.note,
      link: '/attendance',
    });
    return toCorrectionDto(updated);
  }

  async cancelCorrection(user: RequestUser, id: string): Promise<CorrectionDto> {
    const c = await this.prisma.attendanceCorrection.findUnique({ where: { id } });
    if (!c || c.employeeId !== user.employeeId) throw new NotFoundException('Correction not found');
    if (c.status !== 'PENDING') throw new ConflictException('Only pending corrections can be cancelled.');
    const updated = await this.prisma.attendanceCorrection.update({
      where: { id }, data: { status: 'CANCELLED' }, include: { employee: empName, reviewer: empName },
    });
    return toCorrectionDto(updated);
  }

  // ---------------------------------------------------------------- helpers

  async shift(): Promise<Shift> {
    return this.settings.get('attendance.shift');
  }

  async context(start: string, end: string): Promise<DayContext> {
    const [today, tz, shift, weekOff, holidays] = await Promise.all([
      this.calendar.today(), this.calendar.timezone(), this.shift(), this.calendar.weekOff(), this.calendar.holidays(start, end),
    ]);
    return { today, tz, shift, weekOff, holidays };
  }

  buildDay(date: string, rec: AttendanceRecord | null, ctx: DayContext, leave: LeaveOnDay | undefined): AttendanceDay {
    const base: AttendanceDay = {
      date,
      status: 'UPCOMING',
      checkInAt: rec?.checkInAt?.toISOString() ?? null,
      checkOutAt: rec?.checkOutAt?.toISOString() ?? null,
      checkIn: rec?.checkInAt ? localTime(rec.checkInAt, ctx.tz) : null,
      checkOut: rec?.checkOutAt ? localTime(rec.checkOutAt, ctx.tz) : null,
      workedMinutes: rec?.workedMinutes ?? null,
      isLate: rec?.isLate ?? false,
      workMode: rec?.workMode ?? null,
      ...(ctx.holidays.has(date) ? { holidayName: ctx.holidays.get(date) } : {}),
      ...(leave ? { leaveType: leave.typeName } : {}),
    };
    base.status = dayStatus(date, rec, ctx, leave);
    return base;
  }

  private async selfEmployee(user: RequestUser) {
    if (!user.employeeId) throw new BadRequestException('This account has no employee profile.');
    const emp = await this.prisma.employee.findUnique({ where: { id: user.employeeId } });
    if (!emp || emp.status !== 'ACTIVE') throw new ForbiddenException('Your employee profile is not active.');
    return emp;
  }
}

export function dayStatus(date: string, rec: AttendanceRecord | null, ctx: DayContext, leave: LeaveOnDay | undefined): DayStatus {
  if (rec?.checkInAt) {
    if (!rec.checkOutAt) return date === ctx.today ? 'WORKING' : 'MISSED_CHECKOUT';
    const mins = rec.workedMinutes ?? 0;
    if (mins >= ctx.shift.minFullDayHours * 60) return 'PRESENT';
    if (mins >= ctx.shift.minHalfDayHours * 60) return leave?.halfDay ? 'PRESENT' : 'HALF_DAY';
    return 'SHORT';
  }
  if (ctx.holidays.has(date)) return 'HOLIDAY';
  if (ctx.weekOff.has(dayOfWeek(date))) return 'WEEK_OFF';
  if (leave) return leave.halfDay ? 'HALF_DAY_LEAVE' : 'ON_LEAVE';
  if (date > ctx.today) return 'UPCOMING';
  if (date === ctx.today) return 'NOT_MARKED';
  return 'ABSENT';
}

export function summarise(days: AttendanceDay[]): AttendanceMonth['summary'] {
  const count = (...s: DayStatus[]) => days.filter((d) => s.includes(d.status)).length;
  const present = count('PRESENT', 'WORKING', 'MISSED_CHECKOUT');
  const halfDay = count('HALF_DAY', 'SHORT');
  const onLeave = count('ON_LEAVE') + 0.5 * count('HALF_DAY_LEAVE');
  const absent = count('ABSENT');
  const late = days.filter((d) => d.isLate).length;
  // Working days so far: every elapsed day that is not a holiday or week off.
  const workingDays = days.filter((d) => !['HOLIDAY', 'WEEK_OFF', 'UPCOMING'].includes(d.status) && !(d.status === 'NOT_MARKED')).length;
  const base = workingDays - onLeave;
  const attendancePercent = base > 0 ? Math.round(((present + 0.5 * halfDay) / base) * 1000) / 10 : null;
  return { present, halfDay, late, absent, onLeave, workingDays, attendancePercent };
}

function toCorrectionDto(c: {
  id: string; date: Date; requestedCheckIn: string | null; requestedCheckOut: string | null; reason: string;
  status: CorrectionDto['status']; reviewedAt: Date | null; reviewNote: string | null; createdAt: Date;
  employee: { id: string; firstName: string; lastName: string; employeeCode: string };
  reviewer: { id: string; firstName: string; lastName: string } | null;
}): CorrectionDto {
  return {
    id: c.id,
    employee: { id: c.employee.id, fullName: `${c.employee.firstName} ${c.employee.lastName}`, employeeCode: c.employee.employeeCode },
    date: isoDate(c.date),
    requestedCheckIn: c.requestedCheckIn,
    requestedCheckOut: c.requestedCheckOut,
    reason: c.reason,
    status: c.status,
    reviewer: c.reviewer ? { id: c.reviewer.id, fullName: `${c.reviewer.firstName} ${c.reviewer.lastName}` } : null,
    reviewedAt: c.reviewedAt?.toISOString() ?? null,
    reviewNote: c.reviewNote,
    createdAt: c.createdAt.toISOString(),
  };
}
