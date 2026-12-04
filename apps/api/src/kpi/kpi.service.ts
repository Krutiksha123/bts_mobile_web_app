import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  hasPermission,
  kpiPercent,
  weightedKpiScore,
  type KpiDetailDto,
  type KpiDto,
  type KpiEmployeeSummary,
  type KpiTemplateDto,
} from '@bts/shared';
import { AccessService } from '../access/access.service';
import { WorkCalendarService } from '../attendance/work-calendar.service';
import { AuditService } from '../audit/audit.service';
import type { RequestUser } from '../common/request-user';
import { dateOnly, isoDate } from '../common/time/tz';
import { NotificationsService } from '../notifications/notifications.module';
import { PrismaService } from '../prisma/prisma.service';
import { AssignKpiDto, KpiListQuery, KpiProgressDto, KpiTemplateInput, UpdateKpiDto, UpdateKpiTemplateDto } from './kpi.dto';

const person = { select: { id: true, firstName: true, lastName: true, employeeCode: true } } as const;
type Person = { id: string; firstName: string; lastName: string; employeeCode: string };
export const ref = (e: Person) => ({ id: e.id, fullName: `${e.firstName} ${e.lastName}`, employeeCode: e.employeeCode });
const num = (d: Prisma.Decimal | null) => (d === null ? null : Number(d));

const kpiInclude = {
  employee: person,
  assignedBy: person,
  updates: { orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], take: 1, select: { value: true, createdAt: true } },
  _count: { select: { updates: true } },
} satisfies Prisma.EmployeeKpiInclude;
type KpiRow = Prisma.EmployeeKpiGetPayload<{ include: typeof kpiInclude }>;

@Injectable()
export class KpiService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly calendar: WorkCalendarService,
    private readonly audit: AuditService,
    private readonly notify: NotificationsService,
  ) {}

  // ---------------------------------------------------------------- templates

  async templates(includeInactive = false): Promise<KpiTemplateDto[]> {
    const rows = await this.prisma.kpiTemplate.findMany({
      where: includeInactive ? {} : { isActive: true },
      include: { department: { select: { id: true, name: true } }, designation: { select: { id: true, title: true } }, _count: { select: { kpis: true } } },
      orderBy: [{ isActive: 'desc' }, { title: 'asc' }],
    });
    return rows.map((t) => ({
      id: t.id, title: t.title, description: t.description, unit: t.unit, direction: t.direction, defaultTarget: num(t.defaultTarget),
      weightage: t.weightage, period: t.period, measurement: t.measurement, department: t.department, designation: t.designation,
      isActive: t.isActive, inUse: t._count.kpis,
    }));
  }

  async createTemplate(user: RequestUser, dto: KpiTemplateInput) {
    const t = await this.prisma.kpiTemplate.create({ data: { ...dto, title: dto.title.trim() } });
    await this.audit.log({ actorId: user.userId, action: 'kpi.template.create', entity: 'kpi_template', entityId: t.id, after: t });
    return (await this.templates(true)).find((x) => x.id === t.id)!;
  }

  async updateTemplate(user: RequestUser, id: string, dto: UpdateKpiTemplateDto) {
    const before = await this.prisma.kpiTemplate.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('Template not found');
    const t = await this.prisma.kpiTemplate.update({ where: { id }, data: { ...dto, title: dto.title?.trim() } });
    await this.audit.log({ actorId: user.userId, action: 'kpi.template.update', entity: 'kpi_template', entityId: id, before, after: t });
    return (await this.templates(true)).find((x) => x.id === id)!;
  }

  // ---------------------------------------------------------------- KPIs

  private async visibleWhere(user: RequestUser): Promise<Prisma.EmployeeKpiWhereInput> {
    const ids = await this.access.visibleEmployeeIds(user);
    if (ids === null) return {};
    return { OR: [{ employeeId: { in: ids } }, { assignedById: user.employeeId ?? '__none__' }] };
  }

  private async canManage(user: RequestUser, k: { employeeId: string }) {
    if (!hasPermission(user.roles, 'kpi.manage') || k.employeeId === user.employeeId) return false;
    return this.access.canSeeEmployee(user, k.employeeId);
  }

  private async toDtos(user: RequestUser, rows: KpiRow[]): Promise<KpiDto[]> {
    const manageable = new Map<string, boolean>();
    for (const r of rows) if (!manageable.has(r.employeeId)) manageable.set(r.employeeId, await this.canManage(user, r));
    return rows.map((k) => {
      const actual = k.updates[0] ? Number(k.updates[0].value) : null;
      const target = Number(k.target);
      const canManage = manageable.get(k.employeeId)!;
      return {
        id: k.id,
        templateId: k.templateId,
        employee: ref(k.employee),
        assignedBy: k.assignedBy ? ref(k.assignedBy) : null,
        title: k.title,
        description: k.description,
        unit: k.unit,
        direction: k.direction,
        target,
        weightage: k.weightage,
        measurement: k.measurement,
        periodStart: isoDate(k.periodStart),
        periodEnd: isoDate(k.periodEnd),
        status: k.status,
        actual,
        percent: kpiPercent(k.direction, target, actual),
        lastUpdateAt: k.updates[0]?.createdAt.toISOString() ?? null,
        updateCount: k._count.updates,
        canManage,
        canUpdate: k.status === 'ACTIVE' && (canManage || k.employeeId === user.employeeId),
      };
    });
  }

  async list(user: RequestUser, q: KpiListQuery): Promise<KpiDto[]> {
    const me = user.employeeId ?? '__none__';
    const rows = await this.prisma.employeeKpi.findMany({
      where: {
        AND: [
          await this.visibleWhere(user),
          q.view === 'team' ? {} : q.employeeId ? {} : { employeeId: me },
          q.employeeId ? { employeeId: q.employeeId } : {},
          q.status ? { status: q.status } : {},
          q.to ? { periodStart: { lte: dateOnly(q.to) } } : {},
          q.from ? { periodEnd: { gte: dateOnly(q.from) } } : {},
        ],
      },
      include: kpiInclude,
      orderBy: [{ periodEnd: 'desc' }, { title: 'asc' }],
      take: 1000,
    });
    return this.toDtos(user, rows);
  }

  async get(user: RequestUser, id: string): Promise<KpiDetailDto> {
    const k = await this.prisma.employeeKpi.findFirst({ where: { AND: [{ id }, await this.visibleWhere(user)] }, include: kpiInclude });
    if (!k) throw new NotFoundException('KPI not found');
    const [dto] = await this.toDtos(user, [k]);
    const updates = await this.prisma.kpiUpdate.findMany({ where: { kpiId: id }, include: { recordedBy: person }, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }] });
    return {
      ...dto,
      updates: updates.map((u) => ({
        id: u.id, value: Number(u.value), note: u.note, evidenceLink: u.evidenceLink, recordedBy: u.recordedBy ? ref(u.recordedBy).fullName : null,
        byManager: u.byManager, date: isoDate(u.date), createdAt: u.createdAt.toISOString(),
      })),
    };
  }

  /** Per-employee weighted KPI score for KPIs whose period overlaps from..to. */
  async summary(user: RequestUser, from: string, to: string): Promise<KpiEmployeeSummary[]> {
    const kpis = await this.list(user, { view: 'team', from, to });
    const by = new Map<string, KpiDto[]>();
    for (const k of kpis) by.set(k.employee.id, [...(by.get(k.employee.id) ?? []), k]);
    return [...by.values()]
      .map((ks) => ({
        employee: ks[0].employee,
        kpiCount: ks.length,
        withProgress: ks.filter((k) => k.actual !== null).length,
        score: weightedKpiScore(ks),
        totalWeight: ks.reduce((a, k) => a + k.weightage, 0),
      }))
      .sort((a, b) => a.employee.fullName.localeCompare(b.employee.fullName));
  }

  async assign(user: RequestUser, dto: AssignKpiDto): Promise<KpiDto[]> {
    if (dto.periodEnd < dto.periodStart) throw new BadRequestException('The period must end on or after it starts.');
    const tpl = dto.templateId ? await this.prisma.kpiTemplate.findUnique({ where: { id: dto.templateId } }) : null;
    if (dto.templateId && (!tpl || !tpl.isActive)) throw new BadRequestException('That KPI template is not available.');
    const title = (dto.title ?? tpl?.title)?.trim();
    const target = dto.target ?? (tpl?.defaultTarget !== null && tpl?.defaultTarget !== undefined ? Number(tpl.defaultTarget) : undefined);
    if (!title) throw new BadRequestException('Give the KPI a title or pick a template.');
    if (target === undefined) throw new BadRequestException('Set a target.');
    for (const id of dto.employeeIds) {
      if (id === user.employeeId) throw new BadRequestException('Your own KPIs are set by your manager.');
      if (!(await this.access.canSeeEmployee(user, id))) throw new BadRequestException('You can only assign KPIs to people in your team.');
    }
    const active = await this.prisma.employee.count({ where: { id: { in: dto.employeeIds }, status: 'ACTIVE' } });
    if (active !== dto.employeeIds.length) throw new BadRequestException('KPIs can only be assigned to active employees.');

    const data = {
      templateId: tpl?.id ?? null,
      assignedById: user.employeeId,
      title,
      description: dto.description ?? tpl?.description ?? null,
      unit: dto.unit ?? tpl?.unit ?? null,
      direction: dto.direction ?? tpl?.direction ?? 'HIGHER_IS_BETTER',
      target,
      weightage: dto.weightage ?? tpl?.weightage ?? 0,
      measurement: dto.measurement ?? tpl?.measurement ?? null,
      periodStart: dateOnly(dto.periodStart),
      periodEnd: dateOnly(dto.periodEnd),
    };
    const created = await this.prisma.$transaction(dto.employeeIds.map((employeeId) => this.prisma.employeeKpi.create({ data: { ...data, employeeId } })));
    await this.audit.log({ actorId: user.userId, action: 'kpi.assign', entity: 'employee_kpi', entityId: created[0].id, after: { ...data, employeeIds: dto.employeeIds } });
    await this.notify.toEmployees(dto.employeeIds, {
      type: 'kpi.assigned',
      title: `New KPI: ${title}`,
      body: `Target ${target}${data.unit ? ` ${data.unit}` : ''}, ${dto.periodStart} to ${dto.periodEnd}`,
      link: '/kpi',
    });
    const rows = await this.prisma.employeeKpi.findMany({ where: { id: { in: created.map((c) => c.id) } }, include: kpiInclude });
    return this.toDtos(user, rows);
  }

  async update(user: RequestUser, id: string, dto: UpdateKpiDto): Promise<KpiDetailDto> {
    const before = await this.prisma.employeeKpi.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('KPI not found');
    if (!(await this.canManage(user, before))) throw new ForbiddenException('Only the employee\'s manager can change this KPI.');
    const start = dto.periodStart ?? isoDate(before.periodStart);
    const end = dto.periodEnd ?? isoDate(before.periodEnd);
    if (end < start) throw new BadRequestException('The period must end on or after it starts.');
    const k = await this.prisma.employeeKpi.update({
      where: { id },
      data: {
        ...dto,
        title: dto.title?.trim(),
        periodStart: dto.periodStart ? dateOnly(dto.periodStart) : undefined,
        periodEnd: dto.periodEnd ? dateOnly(dto.periodEnd) : undefined,
      },
    });
    await this.audit.log({ actorId: user.userId, action: 'kpi.update', entity: 'employee_kpi', entityId: id, before, after: k });
    if (dto.target !== undefined && dto.target !== Number(before.target)) {
      await this.notify.toEmployees([before.employeeId], { type: 'kpi.changed', title: `KPI target changed: ${k.title}`, body: `New target ${dto.target}`, link: '/kpi' });
    }
    return this.get(user, id);
  }

  async remove(user: RequestUser, id: string) {
    const before = await this.prisma.employeeKpi.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('KPI not found');
    if (!(await this.canManage(user, before))) throw new ForbiddenException('Only the employee\'s manager can remove this KPI.');
    await this.prisma.employeeKpi.delete({ where: { id } });
    await this.audit.log({ actorId: user.userId, action: 'kpi.delete', entity: 'employee_kpi', entityId: id, before });
  }

  /** Record the current measured value. The owner or their manager can record it; the record shows which. */
  async record(user: RequestUser, id: string, dto: KpiProgressDto): Promise<KpiDetailDto> {
    const k = await this.prisma.employeeKpi.findFirst({ where: { AND: [{ id }, await this.visibleWhere(user)] } });
    if (!k) throw new NotFoundException('KPI not found');
    const isOwner = k.employeeId === user.employeeId;
    if (!isOwner && !(await this.canManage(user, k))) throw new ForbiddenException('Only the KPI owner or their manager can record progress.');
    if (k.status === 'CLOSED') throw new BadRequestException('This KPI is closed.');
    const today = await this.calendar.today();
    const date = dto.date ?? today;
    if (date > today) throw new BadRequestException('Progress cannot be recorded for a future date.');
    if (date < isoDate(k.periodStart)) throw new BadRequestException('That date is before the KPI period starts.');
    const u = await this.prisma.kpiUpdate.create({
      data: { kpiId: id, value: dto.value, note: dto.note?.trim() || null, evidenceLink: dto.evidenceLink || null, recordedById: user.employeeId, byManager: !isOwner, date: dateOnly(date) },
    });
    await this.audit.log({ actorId: user.userId, action: 'kpi.progress', entity: 'employee_kpi', entityId: id, after: { value: dto.value, date, byManager: !isOwner } });
    const other = isOwner ? k.assignedById : k.employeeId;
    if (other && other !== user.employeeId) {
      await this.notify.toEmployees([other], { type: 'kpi.progress', title: `KPI progress recorded: ${k.title}`, body: `Value ${Number(u.value)}${k.unit ? ` ${k.unit}` : ''}`, link: '/kpi' });
    }
    return this.get(user, id);
  }
}
