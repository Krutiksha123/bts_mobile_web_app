import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type LeaveType } from '@prisma/client';
import { hasPermission, type HolidayDto, type LeaveBalanceDto, type LeaveRequestDto, type LeaveTypeDto } from '@bts/shared';
import { AccessService } from '../access/access.service';
import { WorkCalendarService } from '../attendance/work-calendar.service';
import { AuditService } from '../audit/audit.service';
import type { RequestUser } from '../common/request-user';
import { addDays, dateOnly, isoDate } from '../common/time/tz';
import { NotificationsService } from '../notifications/notifications.module';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { AdjustBalanceDto, ApplyLeaveDto, CreateHolidayDto, CreateLeaveTypeDto, LeaveListQuery, UpdateLeaveTypeDto } from './leave.dto';

/** How far back leave can be applied (e.g. sick leave after the fact). ASSUMPTION, see docs/ASSUMPTIONS.md. */
export const BACKDATE_WINDOW_DAYS = 30;

const num = (d: Prisma.Decimal | number | null | undefined) => (d === null || d === undefined ? 0 : Number(d));
const roundHalf = (n: number) => Math.round(n * 2) / 2;
const empName = { select: { id: true, firstName: true, lastName: true, employeeCode: true } } as const;
const requestInclude = { employee: empName, approver: empName, leaveType: { select: { id: true, code: true, name: true } } } as const;
type RequestRow = Prisma.LeaveRequestGetPayload<{ include: typeof requestInclude }>;

@Injectable()
export class LeaveService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly calendar: WorkCalendarService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly notify: NotificationsService,
  ) {}

  // ---------------------------------------------------------------- types

  async types(includeInactive = false): Promise<LeaveTypeDto[]> {
    const rows = await this.prisma.leaveType.findMany({ where: includeInactive ? {} : { isActive: true }, orderBy: { code: 'asc' } });
    return rows.map(toTypeDto);
  }

  async createType(user: RequestUser, dto: CreateLeaveTypeDto): Promise<LeaveTypeDto> {
    try {
      const t = await this.prisma.leaveType.create({ data: { ...dto, annualQuota: dto.annualQuota ?? null } });
      await this.audit.log({ actorId: user.userId, action: 'leave_type.create', entity: 'leave_type', entityId: t.id, after: t });
      return toTypeDto(t);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ConflictException('A leave type with this code exists');
      throw e;
    }
  }

  async updateType(user: RequestUser, id: string, dto: UpdateLeaveTypeDto): Promise<LeaveTypeDto> {
    const before = await this.prisma.leaveType.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('Leave type not found');
    const t = await this.prisma.leaveType.update({ where: { id }, data: dto });
    await this.audit.log({ actorId: user.userId, action: 'leave_type.update', entity: 'leave_type', entityId: id, before, after: t });
    return toTypeDto(t);
  }

  // ---------------------------------------------------------------- balances

  async balances(user: RequestUser, employeeId: string, year?: number): Promise<LeaveBalanceDto[]> {
    if (!(await this.access.canSeeEmployee(user, employeeId))) throw new NotFoundException('Employee not found');
    const y = year ?? Number((await this.calendar.today()).slice(0, 4));
    await this.ensureBalances(employeeId, y);
    const [rows, pending] = await Promise.all([
      this.prisma.leaveBalance.findMany({ where: { employeeId, year: y, leaveType: { isActive: true } }, include: { leaveType: true }, orderBy: { leaveType: { code: 'asc' } } }),
      this.pendingDays(employeeId, y),
    ]);
    return rows.map((b) => {
      const unlimited = b.leaveType.annualQuota === null;
      const p = pending.get(b.leaveTypeId) ?? 0;
      return {
        leaveType: { id: b.leaveType.id, code: b.leaveType.code, name: b.leaveType.name, unlimited },
        year: y,
        allocated: num(b.allocated),
        carriedIn: num(b.carriedIn),
        adjustment: num(b.adjustment),
        used: num(b.used),
        pending: p,
        available: unlimited ? null : num(b.allocated) + num(b.carriedIn) + num(b.adjustment) - num(b.used) - p,
      };
    });
  }

  async adjustBalance(user: RequestUser, employeeId: string, leaveTypeId: string, dto: AdjustBalanceDto) {
    await this.ensureBalances(employeeId, dto.year);
    const b = await this.prisma.leaveBalance.findUnique({ where: { employeeId_leaveTypeId_year: { employeeId, leaveTypeId, year: dto.year } } });
    if (!b) throw new NotFoundException('Balance not found');
    const updated = await this.prisma.leaveBalance.update({ where: { id: b.id }, data: { adjustment: dto.adjustment } });
    await this.audit.log({
      actorId: user.userId, action: 'leave_balance.adjust', entity: 'leave_balance', entityId: b.id,
      before: { adjustment: num(b.adjustment) }, after: { adjustment: dto.adjustment, reason: dto.reason },
    });
    return { id: updated.id, adjustment: num(updated.adjustment) };
  }

  /** Creates the year's balance rows on first use: pro-rated quota plus carry-forward from last year. */
  async ensureBalances(employeeId: string, year: number) {
    const [types, existing, emp] = await Promise.all([
      this.prisma.leaveType.findMany({ where: { isActive: true } }),
      this.prisma.leaveBalance.findMany({ where: { employeeId, year }, select: { leaveTypeId: true } }),
      this.prisma.employee.findUnique({ where: { id: employeeId } }),
    ]);
    if (!emp) throw new NotFoundException('Employee not found');
    const have = new Set(existing.map((e) => e.leaveTypeId));
    const missing = types.filter((t) => !have.has(t.id));
    if (!missing.length) return;
    const prorate = await this.settings.get('leave.prorateFirstYear');
    const joined = emp.dateOfJoining;
    for (const t of missing) {
      const quota = t.annualQuota === null ? 0 : num(t.annualQuota);
      let allocated = quota;
      if (prorate && joined.getUTCFullYear() === year) allocated = roundHalf((quota * (12 - joined.getUTCMonth())) / 12);
      if (joined.getUTCFullYear() > year) allocated = 0;
      let carriedIn = 0;
      if (num(t.carryForward) > 0) {
        const prev = await this.prisma.leaveBalance.findUnique({ where: { employeeId_leaveTypeId_year: { employeeId, leaveTypeId: t.id, year: year - 1 } } });
        if (prev) {
          const left = num(prev.allocated) + num(prev.carriedIn) + num(prev.adjustment) - num(prev.used);
          carriedIn = Math.max(0, Math.min(num(t.carryForward), left));
        }
      }
      await this.prisma.leaveBalance.upsert({
        where: { employeeId_leaveTypeId_year: { employeeId, leaveTypeId: t.id, year } },
        create: { employeeId, leaveTypeId: t.id, year, allocated, carriedIn },
        update: {},
      });
    }
  }

  private async pendingDays(employeeId: string, year: number, excludeId?: string): Promise<Map<string, number>> {
    const rows = await this.prisma.leaveRequest.groupBy({
      by: ['leaveTypeId'],
      where: {
        employeeId,
        status: 'PENDING',
        startDate: { gte: dateOnly(`${year}-01-01`), lte: dateOnly(`${year}-12-31`) },
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      _sum: { days: true },
    });
    return new Map(rows.map((r) => [r.leaveTypeId, num(r._sum.days)]));
  }

  // ---------------------------------------------------------------- requests

  /** Working days a request would use, honouring week-offs, holidays and half days. */
  async countDays(type: LeaveType, start: string, end: string, halfDay: boolean): Promise<number> {
    const working = await this.calendar.workingDates(start, end);
    if (halfDay) return working.length ? 0.5 : 0;
    return working.length;
  }

  async apply(user: RequestUser, dto: ApplyLeaveDto): Promise<LeaveRequestDto> {
    if (!user.employeeId) throw new BadRequestException('This account has no employee profile.');
    const emp = await this.prisma.employee.findUnique({ where: { id: user.employeeId } });
    if (!emp || emp.status !== 'ACTIVE') throw new ForbiddenException('Your employee profile is not active.');
    const type = await this.prisma.leaveType.findUnique({ where: { id: dto.leaveTypeId } });
    if (!type || !type.isActive) throw new BadRequestException('Unknown leave type.');

    if (dto.endDate < dto.startDate) throw new BadRequestException('End date must be on or after the start date.');
    if (dto.startDate.slice(0, 4) !== dto.endDate.slice(0, 4)) throw new BadRequestException('Leave cannot cross into a new year. Please split it into two requests.');
    const halfDay = !!dto.halfDay;
    if (halfDay) {
      if (dto.startDate !== dto.endDate) throw new BadRequestException('A half day must start and end on the same date.');
      if (!type.allowHalfDay || !(await this.settings.get('leave.allowHalfDay'))) throw new BadRequestException(`${type.name} cannot be taken as a half day.`);
    }
    const today = await this.calendar.today();
    if (dto.startDate < addDays(today, -BACKDATE_WINDOW_DAYS)) throw new BadRequestException(`Leave can be applied at most ${BACKDATE_WINDOW_DAYS} days back.`);
    if (dto.startDate < isoDate(emp.dateOfJoining)) throw new BadRequestException('Leave cannot start before your joining date.');

    const days = await this.countDays(type, dto.startDate, dto.endDate, halfDay);
    if (days === 0) throw new BadRequestException('Those dates are all holidays or week offs, so no leave is needed.');

    const overlap = await this.prisma.leaveRequest.findFirst({
      where: {
        employeeId: emp.id,
        status: { in: ['PENDING', 'APPROVED'] },
        startDate: { lte: dateOnly(dto.endDate) },
        endDate: { gte: dateOnly(dto.startDate) },
      },
    });
    if (overlap) throw new ConflictException(`You already have a ${overlap.status.toLowerCase()} leave request covering ${isoDate(overlap.startDate)} to ${isoDate(overlap.endDate)}.`);

    const year = Number(dto.startDate.slice(0, 4));
    if (type.annualQuota !== null) {
      const bal = (await this.balances(user, emp.id, year)).find((b) => b.leaveType.id === type.id);
      const available = bal?.available ?? 0;
      if (days > available) throw new BadRequestException(`Not enough ${type.name} balance: ${available} day(s) available, ${days} requested.`);
    } else {
      await this.ensureBalances(emp.id, year);
    }

    const r = await this.prisma.leaveRequest.create({
      data: {
        employeeId: emp.id,
        leaveTypeId: type.id,
        startDate: dateOnly(dto.startDate),
        endDate: dateOnly(dto.endDate),
        halfDay,
        days,
        reason: dto.reason.trim(),
        approverId: emp.reportingManagerId,
      },
      include: requestInclude,
    });
    await this.audit.log({ actorId: user.userId, action: 'leave.apply', entity: 'leave_request', entityId: r.id, after: toRequestDto(r) });
    const n = {
      type: 'leave.submitted',
      title: `Leave request from ${emp.firstName} ${emp.lastName}`,
      body: `${type.name}, ${describeDates(r)} (${days} day${days === 1 ? '' : 's'})`,
      link: '/leave?tab=approvals',
    };
    if (emp.reportingManagerId) await this.notify.toEmployees([emp.reportingManagerId], n);
    else await this.notify.toRole('HR_ADMIN', n);
    return toRequestDto(r);
  }

  async list(user: RequestUser, q: LeaveListQuery): Promise<LeaveRequestDto[]> {
    const view = q.view ?? 'mine';
    let where: Prisma.LeaveRequestWhereInput;
    if (view === 'mine') {
      if (!user.employeeId) return [];
      where = { employeeId: user.employeeId };
    } else if (view === 'approvals') {
      if (hasPermission(user.roles, 'leave.manage')) {
        where = { employeeId: { not: user.employeeId ?? undefined } };
      } else if (hasPermission(user.roles, 'leave.approve')) {
        where = { approverId: user.employeeId ?? '__none__' };
      } else {
        throw new ForbiddenException('You do not approve leave');
      }
    } else {
      const visible = await this.access.visibleEmployeeIds(user);
      where = visible ? { employeeId: { in: visible } } : {};
    }
    if (q.year) where.startDate = { gte: dateOnly(`${q.year}-01-01`), lte: dateOnly(`${q.year}-12-31`) };
    const rows = await this.prisma.leaveRequest.findMany({
      where: { ...where, ...(q.status ? { status: q.status } : {}) },
      include: requestInclude,
      orderBy: [{ startDate: 'desc' }],
      take: 300,
    });
    return rows.map(toRequestDto);
  }

  async decide(user: RequestUser, id: string, decision: 'APPROVE' | 'REJECT', note?: string): Promise<LeaveRequestDto> {
    const r = await this.prisma.leaveRequest.findUnique({ where: { id }, include: { ...requestInclude, leaveType: true } });
    if (!r) throw new NotFoundException('Leave request not found');
    if (r.status !== 'PENDING') throw new ConflictException('This request has already been decided or cancelled.');
    if (r.employeeId === user.employeeId) throw new ForbiddenException('You cannot approve your own leave.');
    const isApprover = !!user.employeeId && r.approverId === user.employeeId;
    if (!isApprover && !hasPermission(user.roles, 'leave.manage')) throw new ForbiddenException('You are not the approver for this request.');

    const year = r.startDate.getUTCFullYear();
    const updated = await this.prisma.$transaction(async (tx) => {
      if (decision === 'APPROVE') {
        await this.ensureBalances(r.employeeId, year);
        const bal = await tx.leaveBalance.findUniqueOrThrow({
          where: { employeeId_leaveTypeId_year: { employeeId: r.employeeId, leaveTypeId: r.leaveTypeId, year } },
        });
        if (r.leaveType.annualQuota !== null) {
          const otherPending = (await this.pendingDays(r.employeeId, year, r.id)).get(r.leaveTypeId) ?? 0;
          const available = num(bal.allocated) + num(bal.carriedIn) + num(bal.adjustment) - num(bal.used) - otherPending;
          if (num(r.days) > available) {
            throw new BadRequestException(`Not enough ${r.leaveType.name} balance to approve: ${available} day(s) available.`);
          }
        }
        await tx.leaveBalance.update({ where: { id: bal.id }, data: { used: { increment: r.days } } });
      }
      return tx.leaveRequest.update({
        where: { id },
        data: { status: decision === 'APPROVE' ? 'APPROVED' : 'REJECTED', decidedById: user.userId, decidedAt: new Date(), decisionNote: note ?? null },
        include: requestInclude,
      });
    });
    await this.audit.log({ actorId: user.userId, action: `leave.${decision.toLowerCase()}`, entity: 'leave_request', entityId: id, before: { status: 'PENDING' }, after: { status: updated.status, note } });
    await this.notify.toEmployees([r.employeeId], {
      type: `leave.${updated.status.toLowerCase()}`,
      title: `Your ${r.leaveType.name} was ${updated.status === 'APPROVED' ? 'approved' : 'rejected'}`,
      body: [describeDates(updated), note].filter(Boolean).join('. '),
      link: '/leave',
    });
    return toRequestDto(updated);
  }

  async cancel(user: RequestUser, id: string): Promise<LeaveRequestDto> {
    const r = await this.prisma.leaveRequest.findUnique({ where: { id }, include: requestInclude });
    if (!r || r.employeeId !== user.employeeId) throw new NotFoundException('Leave request not found');
    const today = await this.calendar.today();
    if (r.status === 'APPROVED' && isoDate(r.startDate) <= today) {
      throw new BadRequestException('Leave that has already started cannot be cancelled here. Please ask HR.');
    }
    if (r.status !== 'PENDING' && r.status !== 'APPROVED') throw new ConflictException('This request cannot be cancelled.');
    const wasApproved = r.status === 'APPROVED';
    const updated = await this.prisma.$transaction(async (tx) => {
      if (wasApproved) {
        await tx.leaveBalance.update({
          where: { employeeId_leaveTypeId_year: { employeeId: r.employeeId, leaveTypeId: r.leaveTypeId, year: r.startDate.getUTCFullYear() } },
          data: { used: { decrement: r.days } },
        });
      }
      return tx.leaveRequest.update({ where: { id }, data: { status: 'CANCELLED' }, include: requestInclude });
    });
    await this.audit.log({ actorId: user.userId, action: 'leave.cancel', entity: 'leave_request', entityId: id, before: { status: r.status }, after: { status: 'CANCELLED' } });
    if (r.approverId) {
      await this.notify.toEmployees([r.approverId], {
        type: 'leave.cancelled',
        title: `${r.employee.firstName} ${r.employee.lastName} cancelled ${wasApproved ? 'approved' : 'pending'} leave`,
        body: `${r.leaveType.name}, ${describeDates(r)}`,
        link: '/leave?tab=team',
      });
    }
    return toRequestDto(updated);
  }

  /** Approved and pending leave in a month for everyone the user can see. */
  async calendarFor(user: RequestUser, month?: string, departmentId?: string): Promise<LeaveRequestDto[]> {
    const m = month ?? (await this.calendar.today()).slice(0, 7);
    const [y, mo] = m.split('-').map(Number);
    const start = `${m}-01`;
    const end = isoDate(new Date(Date.UTC(y, mo, 0)));
    const visible = await this.access.visibleEmployeeIds(user);
    const rows = await this.prisma.leaveRequest.findMany({
      where: {
        status: { in: ['APPROVED', 'PENDING'] },
        startDate: { lte: dateOnly(end) },
        endDate: { gte: dateOnly(start) },
        ...(visible ? { employeeId: { in: visible } } : {}),
        ...(departmentId ? { employee: { departmentId } } : {}),
      },
      include: requestInclude,
      orderBy: { startDate: 'asc' },
    });
    return rows.map(toRequestDto);
  }

  // ---------------------------------------------------------------- holidays

  async holidays(year?: number): Promise<HolidayDto[]> {
    const y = year ?? Number((await this.calendar.today()).slice(0, 4));
    const rows = await this.prisma.holiday.findMany({
      where: { date: { gte: dateOnly(`${y}-01-01`), lte: dateOnly(`${y}-12-31`) } },
      orderBy: { date: 'asc' },
    });
    return rows.map((h) => ({ id: h.id, date: isoDate(h.date), name: h.name, optional: h.optional }));
  }

  async addHoliday(user: RequestUser, dto: CreateHolidayDto): Promise<HolidayDto> {
    try {
      const h = await this.prisma.holiday.create({ data: { date: dateOnly(dto.date), name: dto.name.trim(), optional: !!dto.optional } });
      await this.audit.log({ actorId: user.userId, action: 'holiday.create', entity: 'holiday', entityId: h.id, after: dto });
      return { id: h.id, date: isoDate(h.date), name: h.name, optional: h.optional };
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ConflictException('There is already a holiday on that date');
      throw e;
    }
  }

  async removeHoliday(user: RequestUser, id: string) {
    const h = await this.prisma.holiday.findUnique({ where: { id } });
    if (!h) throw new NotFoundException('Holiday not found');
    await this.prisma.holiday.delete({ where: { id } });
    await this.audit.log({ actorId: user.userId, action: 'holiday.delete', entity: 'holiday', entityId: id, before: { date: isoDate(h.date), name: h.name } });
  }

  // ---------------------------------------------------------------- escalation (used by the scheduler)

  /**
   * Pending requests older than leave.escalateAfterHours move to the approver's own
   * manager (or to HR if there is none). Each request escalates once.
   */
  async escalateOverdue(now = new Date()): Promise<number> {
    const hours = await this.settings.get('leave.escalateAfterHours');
    const cutoff = new Date(now.getTime() - hours * 3_600_000);
    const overdue = await this.prisma.leaveRequest.findMany({
      where: { status: 'PENDING', escalatedAt: null, createdAt: { lt: cutoff } },
      include: { ...requestInclude, approver: { select: { ...empName.select, reportingManagerId: true } } },
    });
    for (const r of overdue) {
      const next = r.approver?.reportingManagerId && r.approver.reportingManagerId !== r.employeeId ? r.approver.reportingManagerId : null;
      await this.prisma.leaveRequest.update({ where: { id: r.id }, data: { escalatedAt: now, ...(next ? { approverId: next } : {}) } });
      const n = {
        type: 'leave.escalated',
        title: `Leave request waiting over ${hours} hours: ${r.employee.firstName} ${r.employee.lastName}`,
        body: `${r.leaveType.name}, ${describeDates(r)}. Escalated for a decision.`,
        link: '/leave?tab=approvals',
      };
      if (next) await this.notify.toEmployees([next], n);
      else await this.notify.toRole('HR_ADMIN', n);
      await this.audit.log({ actorId: null, action: 'leave.escalate', entity: 'leave_request', entityId: r.id, after: { approverId: next ?? 'HR' } });
    }
    return overdue.length;
  }
}

function describeDates(r: { startDate: Date; endDate: Date; halfDay: boolean }) {
  const s = isoDate(r.startDate);
  const e = isoDate(r.endDate);
  return s === e ? `${s}${r.halfDay ? ' (half day)' : ''}` : `${s} to ${e}`;
}

function toTypeDto(t: LeaveType): LeaveTypeDto {
  return {
    id: t.id, code: t.code, name: t.name,
    annualQuota: t.annualQuota === null ? null : num(t.annualQuota),
    carryForward: num(t.carryForward), isPaid: t.isPaid, allowHalfDay: t.allowHalfDay, isActive: t.isActive,
  };
}

function toRequestDto(r: RequestRow): LeaveRequestDto {
  return {
    id: r.id,
    employee: { id: r.employee.id, fullName: `${r.employee.firstName} ${r.employee.lastName}`, employeeCode: r.employee.employeeCode },
    leaveType: r.leaveType,
    startDate: isoDate(r.startDate),
    endDate: isoDate(r.endDate),
    halfDay: r.halfDay,
    days: num(r.days),
    reason: r.reason,
    status: r.status,
    approver: r.approver ? { id: r.approver.id, fullName: `${r.approver.firstName} ${r.approver.lastName}` } : null,
    decidedAt: r.decidedAt?.toISOString() ?? null,
    decisionNote: r.decisionNote,
    createdAt: r.createdAt.toISOString(),
  };
}
