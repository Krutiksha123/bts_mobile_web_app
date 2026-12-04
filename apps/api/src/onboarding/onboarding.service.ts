import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type OnboardingItem } from '@prisma/client';
import { hasPermission, type OnboardingDto, type OnboardingItemDto, type OnboardingSummaryDto, type OnboardingTemplateItemDto } from '@bts/shared';
import { AccessService } from '../access/access.service';
import { WorkCalendarService } from '../attendance/work-calendar.service';
import { AuditService } from '../audit/audit.service';
import type { RequestUser } from '../common/request-user';
import { addDays, dateOnly, isoDate } from '../common/time/tz';
import { ref } from '../kpi/kpi.service';
import { NotificationsService } from '../notifications/notifications.module';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { ChecklistItemInput, ItemStatusDto, TemplateItemInput, UpdateTemplateItemDto } from './onboarding.dto';

const employeeSelect = {
  id: true, firstName: true, lastName: true, employeeCode: true, dateOfJoining: true, userId: true, reportingManagerId: true,
  department: { select: { name: true } },
  reportingManager: { select: { firstName: true, lastName: true } },
} as const;
const include = {
  employee: { select: employeeSelect },
  items: { orderBy: [{ sortOrder: 'asc' }, { dueDate: 'asc' }] },
} satisfies Prisma.OnboardingChecklistInclude;
type Row = Prisma.OnboardingChecklistGetPayload<{ include: typeof include }>;

@Injectable()
export class OnboardingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly calendar: WorkCalendarService,
    private readonly audit: AuditService,
    private readonly notify: NotificationsService,
    private readonly storage: StorageService,
  ) {}

  private isHr = (user: RequestUser) => hasPermission(user.roles, 'onboarding.manage');

  // ---------------------------------------------------------------- template

  async template(): Promise<OnboardingTemplateItemDto[]> {
    const rows = await this.prisma.onboardingTemplateItem.findMany({ orderBy: [{ isActive: 'desc' }, { sortOrder: 'asc' }, { createdAt: 'asc' }] });
    return rows.map((r) => ({ id: r.id, title: r.title, description: r.description, owner: r.owner, isDocument: r.isDocument, dueOffsetDays: r.dueOffsetDays, sortOrder: r.sortOrder, isActive: r.isActive }));
  }

  async addTemplateItem(user: RequestUser, dto: TemplateItemInput) {
    const t = await this.prisma.onboardingTemplateItem.create({ data: { ...dto, title: dto.title.trim() } });
    await this.audit.log({ actorId: user.userId, action: 'onboarding.template.create', entity: 'onboarding_template_item', entityId: t.id, after: t });
    return this.template();
  }

  async updateTemplateItem(user: RequestUser, id: string, dto: UpdateTemplateItemDto) {
    const before = await this.prisma.onboardingTemplateItem.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('Item not found');
    const t = await this.prisma.onboardingTemplateItem.update({ where: { id }, data: { ...dto, title: dto.title?.trim() } });
    await this.audit.log({ actorId: user.userId, action: 'onboarding.template.update', entity: 'onboarding_template_item', entityId: id, before, after: t });
    return this.template();
  }

  // ---------------------------------------------------------------- checklists

  /** Copy the active template into a checklist for the employee. Used by HR and when an employee is added. */
  async start(employeeId: string, startedById: string | null, actorUserId: string | null): Promise<string> {
    const emp = await this.prisma.employee.findUnique({ where: { id: employeeId }, select: { dateOfJoining: true, status: true } });
    if (!emp) throw new NotFoundException('Employee not found');
    if (await this.prisma.onboardingChecklist.findUnique({ where: { employeeId } })) throw new ConflictException('Onboarding has already started for this employee.');
    const tpl = await this.prisma.onboardingTemplateItem.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] });
    // Due dates count from the joining date, or from today for someone who joined earlier.
    const today = await this.calendar.today();
    const joining = isoDate(emp.dateOfJoining) > today ? isoDate(emp.dateOfJoining) : today;
    const c = await this.prisma.onboardingChecklist.create({
      data: {
        employeeId,
        startedById,
        items: {
          create: tpl.map((t, i) => ({
            title: t.title, description: t.description, owner: t.owner, isDocument: t.isDocument, sortOrder: i, dueDate: dateOnly(addDays(joining, t.dueOffsetDays)),
          })),
        },
      },
    });
    await this.audit.log({ actorId: actorUserId, action: 'onboarding.start', entity: 'onboarding_checklist', entityId: c.id, after: { employeeId, items: tpl.length } });
    await this.notify.toEmployees([employeeId], { type: 'onboarding.started', title: 'Welcome! Your joining checklist is ready', body: 'Open your profile to see what to complete.', link: '/onboarding/me' });
    return c.id;
  }

  async startByHr(user: RequestUser, employeeId: string): Promise<OnboardingDto> {
    await this.start(employeeId, user.employeeId, user.userId);
    return this.forEmployee(user, employeeId);
  }

  private async canSee(user: RequestUser, employeeId: string) {
    if (this.isHr(user) || employeeId === user.employeeId) return true;
    return user.scope !== 'SELF' && this.access.canSeeEmployee(user, employeeId);
  }

  private async canActOn(user: RequestUser, c: Row, item: OnboardingItem) {
    if (this.isHr(user)) return true;
    if (item.owner === 'EMPLOYEE') return c.employeeId === user.employeeId;
    if (item.owner === 'MANAGER') return c.employeeId !== user.employeeId && user.scope !== 'SELF' && (await this.access.canSeeEmployee(user, c.employeeId));
    return false;
  }

  private async toDto(user: RequestUser, c: Row): Promise<OnboardingDto> {
    const today = await this.calendar.today();
    const doneBy = await this.prisma.employee.findMany({
      where: { id: { in: c.items.map((i) => i.doneById).filter((x): x is string => !!x) } },
      select: { id: true, firstName: true, lastName: true },
    });
    const items: OnboardingItemDto[] = [];
    for (const i of c.items) {
      const by = doneBy.find((d) => d.id === i.doneById);
      items.push({
        id: i.id, title: i.title, description: i.description, owner: i.owner, isDocument: i.isDocument,
        dueDate: i.dueDate ? isoDate(i.dueDate) : null,
        overdue: i.status !== 'DONE' && !!i.dueDate && isoDate(i.dueDate) < today,
        status: i.status, note: i.note, fileName: i.fileName, hasFile: !!i.storageKey,
        doneBy: by ? `${by.firstName} ${by.lastName}` : null, doneAt: i.doneAt?.toISOString() ?? null,
        canAct: await this.canActOn(user, c, i),
      });
    }
    const done = items.filter((i) => i.status === 'DONE').length;
    const e = c.employee;
    return {
      id: c.id,
      employee: { ...ref(e), dateOfJoining: isoDate(e.dateOfJoining), department: e.department?.name ?? null, manager: e.reportingManager ? `${e.reportingManager.firstName} ${e.reportingManager.lastName}` : null },
      startedAt: c.createdAt.toISOString(),
      completedAt: c.completedAt?.toISOString() ?? null,
      total: items.length,
      done,
      percent: items.length ? Math.round((done / items.length) * 100) : 100,
      overdue: items.filter((i) => i.overdue).length,
      items,
    };
  }

  async list(user: RequestUser, status: 'open' | 'completed' | 'all' = 'open'): Promise<OnboardingSummaryDto[]> {
    let empWhere: Prisma.OnboardingChecklistWhereInput = {};
    if (!this.isHr(user)) {
      if (user.scope === 'SELF') return [];
      const ids = await this.access.visibleEmployeeIds(user);
      if (ids !== null) empWhere = { employeeId: { in: ids.filter((i) => i !== user.employeeId) } };
    }
    const rows = await this.prisma.onboardingChecklist.findMany({
      where: { AND: [empWhere, status === 'open' ? { completedAt: null } : status === 'completed' ? { completedAt: { not: null } } : {}] },
      include: { employee: { select: employeeSelect }, items: { select: { status: true, dueDate: true } } },
      orderBy: { createdAt: 'desc' },
    });
    const today = await this.calendar.today();
    return rows.map((c) => {
      const done = c.items.filter((i) => i.status === 'DONE').length;
      return {
        id: c.id,
        employee: { ...ref(c.employee), dateOfJoining: isoDate(c.employee.dateOfJoining), department: c.employee.department?.name ?? null },
        total: c.items.length,
        done,
        percent: c.items.length ? Math.round((done / c.items.length) * 100) : 100,
        overdue: c.items.filter((i) => i.status !== 'DONE' && i.dueDate && isoDate(i.dueDate) < today).length,
        completedAt: c.completedAt?.toISOString() ?? null,
      };
    });
  }

  async forEmployee(user: RequestUser, employeeId: string): Promise<OnboardingDto> {
    if (!(await this.canSee(user, employeeId))) throw new NotFoundException('No onboarding checklist');
    const c = await this.prisma.onboardingChecklist.findUnique({ where: { employeeId }, include });
    if (!c) throw new NotFoundException('No onboarding checklist');
    return this.toDto(user, c);
  }

  private async itemContext(user: RequestUser, itemId: string) {
    const item = await this.prisma.onboardingItem.findUnique({ where: { id: itemId } });
    if (!item) throw new NotFoundException('Item not found');
    const c = await this.prisma.onboardingChecklist.findUnique({ where: { id: item.checklistId }, include });
    if (!c || !(await this.canSee(user, c.employeeId))) throw new NotFoundException('Item not found');
    return { item, c };
  }

  async addItem(user: RequestUser, checklistId: string, dto: ChecklistItemInput): Promise<OnboardingDto> {
    const c = await this.prisma.onboardingChecklist.findUnique({ where: { id: checklistId }, include: { items: { select: { sortOrder: true } } } });
    if (!c) throw new NotFoundException('Checklist not found');
    await this.prisma.onboardingItem.create({
      data: {
        checklistId, title: dto.title.trim(), description: dto.description ?? null, owner: dto.owner ?? 'HR', isDocument: dto.isDocument ?? false,
        dueDate: dto.dueDate ? dateOnly(dto.dueDate) : null, sortOrder: Math.max(-1, ...c.items.map((i) => i.sortOrder)) + 1,
      },
    });
    await this.syncCompletion(checklistId);
    return this.forEmployee(user, c.employeeId);
  }

  async removeItem(user: RequestUser, itemId: string): Promise<OnboardingDto> {
    const { item, c } = await this.itemContext(user, itemId);
    if (!this.isHr(user)) throw new ForbiddenException('Only HR can remove checklist items.');
    await this.prisma.onboardingItem.delete({ where: { id: itemId } });
    if (item.storageKey) await this.storage.remove(item.storageKey);
    await this.audit.log({ actorId: user.userId, action: 'onboarding.item.delete', entity: 'onboarding_item', entityId: itemId, before: item });
    await this.syncCompletion(c.id);
    return this.forEmployee(user, c.employeeId);
  }

  /**
   * Item owners mark their items done. For documents the employee submits and HR verifies (DONE).
   * HR can set any status.
   */
  async setStatus(user: RequestUser, itemId: string, dto: ItemStatusDto): Promise<OnboardingDto> {
    const { item, c } = await this.itemContext(user, itemId);
    if (!(await this.canActOn(user, c, item))) throw new ForbiddenException('This item is for someone else to complete.');
    if (!this.isHr(user) && item.isDocument && dto.status === 'DONE') throw new ForbiddenException('HR verifies documents. Mark it as submitted instead.');
    if (dto.status === 'SUBMITTED' && !item.isDocument) throw new BadRequestException('Only document items can be submitted.');
    await this.prisma.onboardingItem.update({
      where: { id: itemId },
      data: {
        status: dto.status,
        note: dto.note === undefined ? undefined : dto.note?.trim() || null,
        doneById: dto.status === 'PENDING' ? null : user.employeeId,
        doneAt: dto.status === 'PENDING' ? null : new Date(),
      },
    });
    await this.audit.log({ actorId: user.userId, action: 'onboarding.item.status', entity: 'onboarding_item', entityId: itemId, before: { status: item.status }, after: dto });
    if (dto.status === 'SUBMITTED') {
      await this.notify.toRole('HR_ADMIN', { type: 'onboarding.submitted', title: `${ref(c.employee).fullName} submitted: ${item.title}`, link: `/onboarding/${c.employeeId}` });
    }
    await this.syncCompletion(c.id);
    return this.forEmployee(user, c.employeeId);
  }

  async upload(user: RequestUser, itemId: string, file: Express.Multer.File | undefined): Promise<OnboardingDto> {
    const { item, c } = await this.itemContext(user, itemId);
    if (!(await this.canActOn(user, c, item))) throw new ForbiddenException('This item is for someone else to complete.');
    if (!item.isDocument) throw new BadRequestException('This item does not take a document.');
    if (!file) throw new BadRequestException('Please choose a file.');
    if (file.size > StorageService.MAX_BYTES) throw new BadRequestException('Files can be up to 10 MB.');
    if (item.status === 'DONE' && !this.isHr(user)) throw new BadRequestException('This document has already been verified.');
    const key = await this.storage.save(file.buffer);
    if (item.storageKey) await this.storage.remove(item.storageKey);
    await this.prisma.onboardingItem.update({
      where: { id: itemId },
      data: {
        fileName: file.originalname.slice(0, 200), storageKey: key, mimeType: file.mimetype,
        ...(item.status === 'PENDING' ? { status: 'SUBMITTED' as const, doneById: user.employeeId, doneAt: new Date() } : {}),
      },
    });
    await this.audit.log({ actorId: user.userId, action: 'onboarding.item.upload', entity: 'onboarding_item', entityId: itemId, after: { name: file.originalname } });
    if (!this.isHr(user)) {
      await this.notify.toRole('HR_ADMIN', { type: 'onboarding.submitted', title: `${ref(c.employee).fullName} uploaded: ${item.title}`, link: `/onboarding/${c.employeeId}` });
    }
    return this.forEmployee(user, c.employeeId);
  }

  async download(user: RequestUser, itemId: string) {
    const { item, c } = await this.itemContext(user, itemId);
    // Documents are personal: the employee and HR can open them, not managers.
    if (!this.isHr(user) && c.employeeId !== user.employeeId) throw new NotFoundException('File not found');
    if (!item.storageKey) throw new NotFoundException('File not found');
    return { name: item.fileName ?? 'document', mimeType: item.mimeType ?? 'application/octet-stream', stream: this.storage.stream(item.storageKey) };
  }

  private async syncCompletion(checklistId: string) {
    const c = await this.prisma.onboardingChecklist.findUnique({ where: { id: checklistId }, include: { items: { select: { status: true } }, employee: { select: employeeSelect } } });
    if (!c) return;
    const complete = c.items.length > 0 && c.items.every((i) => i.status === 'DONE');
    if (complete && !c.completedAt) {
      await this.prisma.onboardingChecklist.update({ where: { id: checklistId }, data: { completedAt: new Date() } });
      await this.notify.toRole('HR_ADMIN', { type: 'onboarding.completed', title: `Onboarding complete: ${ref(c.employee).fullName}`, link: `/onboarding/${c.employeeId}` });
    } else if (!complete && c.completedAt) {
      await this.prisma.onboardingChecklist.update({ where: { id: checklistId }, data: { completedAt: null } });
    }
  }

  /** Once a day, tell HR which open checklists have overdue items (scope doc section 10). */
  async overdueAlerts(): Promise<number> {
    const today = await this.calendar.today();
    const day = dateOnly(today);
    const rows = await this.prisma.onboardingChecklist.findMany({
      where: {
        completedAt: null,
        OR: [{ lastHrAlertOn: null }, { lastHrAlertOn: { lt: day } }],
        items: { some: { status: { not: 'DONE' }, dueDate: { lt: day } } },
      },
      include: { employee: { select: employeeSelect }, items: { where: { status: { not: 'DONE' }, dueDate: { lt: day } }, select: { title: true } } },
    });
    for (const c of rows) {
      await this.notify.toRole('HR_ADMIN', {
        type: 'onboarding.overdue',
        title: `${c.items.length} onboarding item${c.items.length === 1 ? '' : 's'} overdue for ${ref(c.employee).fullName}`,
        body: c.items.slice(0, 3).map((i) => i.title).join(', '),
        link: `/onboarding/${c.employeeId}`,
      });
      await this.prisma.onboardingChecklist.update({ where: { id: c.id }, data: { lastHrAlertOn: day } });
    }
    return rows.length;
  }
}
