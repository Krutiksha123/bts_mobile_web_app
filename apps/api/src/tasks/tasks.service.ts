import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type TaskStatus } from '@prisma/client';
import {
  hasPermission,
  OPEN_TASK_STATUSES,
  OWNER_TASK_STATUSES,
  TASK_STATUS_LABELS,
  type DailyUpdateDto,
  type TaskAttachmentDto,
  type TaskDetailDto,
  type TaskDto,
  type TaskSummaryDto,
} from '@bts/shared';
import { AccessService } from '../access/access.service';
import { WorkCalendarService } from '../attendance/work-calendar.service';
import { AuditService } from '../audit/audit.service';
import type { RequestUser } from '../common/request-user';
import { addDays, dateOnly, isoDate } from '../common/time/tz';
import { NotificationsService } from '../notifications/notifications.module';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import {
  CreateTaskDto,
  DailyUpdateInput,
  LinkAttachmentDto,
  ReviewDto,
  SummaryQuery,
  TaskListQuery,
  TaskStatusDto,
  UpdateListQuery,
  UpdateTaskDto,
} from './tasks.dto';

const person = { select: { id: true, firstName: true, lastName: true, employeeCode: true } } as const;
type Person = { id: string; firstName: string; lastName: string; employeeCode: string };
const ref = (e: Person) => ({ id: e.id, fullName: `${e.firstName} ${e.lastName}`, employeeCode: e.employeeCode });
const d = (x: Date | null) => (x ? isoDate(x) : null);
const toDate = (s: string | null | undefined) => (s === undefined ? undefined : s ? dateOnly(s) : null);
const OPEN = OPEN_TASK_STATUSES as TaskStatus[];

const taskInclude = {
  project: { select: { id: true, code: true, name: true } },
  milestone: { select: { id: true, title: true } },
  owner: person,
  createdBy: person,
} satisfies Prisma.TaskInclude;
type TaskRow = Prisma.TaskGetPayload<{ include: typeof taskInclude }>;

const updateInclude = { task: { select: { id: true, number: true, title: true } }, employee: person } satisfies Prisma.TaskUpdateInclude;
type UpdateRow = Prisma.TaskUpdateGetPayload<{ include: typeof updateInclude }>;

@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly calendar: WorkCalendarService,
    private readonly audit: AuditService,
    private readonly notify: NotificationsService,
    private readonly storage: StorageService,
  ) {}

  // ---------- visibility and rights ----------

  /** Tasks a user can see: their scope's tasks, plus tasks they assigned or that sit in projects they own. */
  private async visibleWhere(user: RequestUser): Promise<Prisma.TaskWhereInput> {
    const ids = await this.access.visibleEmployeeIds(user);
    if (ids === null) return {};
    const me = user.employeeId ?? '__none__';
    return { OR: [{ ownerId: { in: ids } }, { createdById: me }, { project: { ownerId: me } }] };
  }

  /** Tasks whose fields, cancellation and daily updates this user may manage. */
  private async manageWhere(user: RequestUser): Promise<Prisma.TaskWhereInput> {
    const me = user.employeeId ?? '__none__';
    const mine: Prisma.TaskWhereInput[] = [{ createdById: me }, { project: { ownerId: me } }];
    if (!hasPermission(user.roles, 'tasks.assign')) return { OR: mine };
    const ids = await this.access.visibleEmployeeIds(user);
    if (ids === null) return { OR: [...mine, { ownerId: { not: me } }] };
    return { OR: [...mine, { ownerId: { in: ids.filter((i) => i !== me) } }] };
  }

  private async canEdit(user: RequestUser, t: { ownerId: string; createdById: string | null; project?: { ownerId?: string | null } | null }) {
    const me = user.employeeId;
    if (!me) return user.scope === 'COMPANY' && hasPermission(user.roles, 'tasks.assign');
    if (t.createdById === me || t.project?.ownerId === me) return true;
    if (!hasPermission(user.roles, 'tasks.assign') || t.ownerId === me) return false;
    return this.access.canSeeEmployee(user, t.ownerId);
  }

  private async findVisible(user: RequestUser, id: string) {
    const t = await this.prisma.task.findFirst({
      where: { AND: [{ id }, await this.visibleWhere(user)] },
      include: { ...taskInclude, project: { select: { id: true, code: true, name: true, ownerId: true } } },
    });
    if (!t) throw new NotFoundException('Task not found');
    return t;
  }

  private async mustEdit(user: RequestUser, id: string) {
    const t = await this.findVisible(user, id);
    if (!(await this.canEdit(user, t))) throw new ForbiddenException('Only the person who assigned this task or their manager can change it.');
    return t;
  }

  // ---------- mapping ----------

  private async toDtos(rows: TaskRow[]): Promise<TaskDto[]> {
    const today = await this.calendar.today();
    const last = await this.prisma.taskUpdate.groupBy({ by: ['taskId'], where: { taskId: { in: rows.map((r) => r.id) } }, _max: { date: true } });
    const lastBy = new Map(last.map((l) => [l.taskId, l._max.date ? isoDate(l._max.date) : null]));
    return rows.map((t) => {
      const lastUpdateDate = lastBy.get(t.id) ?? null;
      return {
        id: t.id,
        number: t.number,
        title: t.title,
        description: t.description,
        project: t.project ? { id: t.project.id, code: t.project.code, name: t.project.name } : null,
        milestone: t.milestone,
        owner: ref(t.owner),
        createdBy: t.createdBy ? ref(t.createdBy) : null,
        priority: t.priority,
        status: t.status,
        progress: t.progress,
        startDate: d(t.startDate),
        dueDate: d(t.dueDate),
        overdue: !!t.dueDate && isoDate(t.dueDate) < today && OPEN.includes(t.status),
        completedAt: t.completedAt?.toISOString() ?? null,
        lastUpdateDate,
        updatedToday: lastUpdateDate === today,
        createdAt: t.createdAt.toISOString(),
        updatedAt: t.updatedAt.toISOString(),
      };
    });
  }

  private updateDto(u: UpdateRow): DailyUpdateDto {
    return {
      id: u.id,
      task: u.task,
      employee: ref(u.employee),
      date: isoDate(u.date),
      workDone: u.workDone,
      nextSteps: u.nextSteps,
      blockers: u.blockers,
      status: u.status,
      progress: u.progress,
      hoursSpent: u.hoursSpent === null ? null : Number(u.hoursSpent),
      link: u.link,
      review: u.review,
      reviewNote: u.reviewNote,
      reviewedAt: u.reviewedAt?.toISOString() ?? null,
      createdAt: u.createdAt.toISOString(),
    };
  }

  // ---------- tasks ----------

  async list(user: RequestUser, q: TaskListQuery): Promise<TaskDto[]> {
    const me = user.employeeId ?? '__none__';
    const today = dateOnly(await this.calendar.today());
    const view = q.view ?? 'mine';
    const viewWhere: Prisma.TaskWhereInput =
      view === 'mine' ? { ownerId: me } : view === 'assigned' ? { createdById: me, ownerId: { not: me } } : await this.visibleWhere(user);
    const where: Prisma.TaskWhereInput = {
      AND: [
        await this.visibleWhere(user),
        viewWhere,
        q.status === 'open' ? { status: { in: OPEN } } : q.status ? { status: q.status } : {},
        q.projectId ? { projectId: q.projectId } : {},
        q.ownerId ? { ownerId: q.ownerId } : {},
        q.overdue === 'true' ? { dueDate: { lt: today }, status: { in: OPEN } } : {},
        q.q ? { OR: [{ title: { contains: q.q, mode: 'insensitive' } }, ...(/^\d+$/.test(q.q) ? [{ number: Number(q.q) }] : [])] } : {},
      ],
    };
    const rows = await this.prisma.task.findMany({
      where,
      include: taskInclude,
      orderBy: [{ dueDate: { sort: 'asc', nulls: 'last' } }, { number: 'desc' }],
      take: 500,
    });
    return this.toDtos(rows);
  }

  async summary(user: RequestUser, q: SummaryQuery): Promise<TaskSummaryDto> {
    const me = user.employeeId ?? '__none__';
    const todayStr = await this.calendar.today();
    const today = dateOnly(todayStr);
    const base: Prisma.TaskWhereInput = q.view === 'team' ? await this.visibleWhere(user) : { ownerId: me };
    const [byStatus, overdue, noUpdate, toReview] = await Promise.all([
      this.prisma.task.groupBy({ by: ['status'], where: base, _count: true }),
      this.prisma.task.count({ where: { AND: [base, { dueDate: { lt: today }, status: { in: OPEN } }] } }),
      this.prisma.task.count({
        where: { AND: [base, { status: { in: ['IN_PROGRESS', 'BLOCKED'] } }, { updates: { none: { date: today } } }] },
      }),
      this.prisma.taskUpdate.count({ where: { review: 'PENDING', task: await this.manageWhere(user) } }),
    ]);
    const n = (s: TaskStatus) => byStatus.find((b) => b.status === s)?._count ?? 0;
    return {
      total: byStatus.reduce((a, b) => a + (b.status === 'CANCELLED' ? 0 : b._count), 0),
      notStarted: n('NOT_STARTED'),
      inProgress: n('IN_PROGRESS'),
      blocked: n('BLOCKED'),
      submitted: n('SUBMITTED'),
      completed: n('COMPLETED'),
      overdue,
      noUpdateToday: noUpdate,
      updatesToReview: toReview,
    };
  }

  async get(user: RequestUser, id: string): Promise<TaskDetailDto> {
    const t = await this.findVisible(user, id);
    const [dto] = await this.toDtos([t]);
    const [comments, attachments, updates] = await Promise.all([
      this.prisma.taskComment.findMany({ where: { taskId: id }, include: { author: { include: { employee: person } } }, orderBy: { createdAt: 'asc' } }),
      this.prisma.taskAttachment.findMany({ where: { taskId: id }, include: { uploadedBy: { include: { employee: person } } }, orderBy: { createdAt: 'asc' } }),
      this.prisma.taskUpdate.findMany({ where: { taskId: id }, include: updateInclude, orderBy: { date: 'desc' }, take: 60 }),
    ]);
    const name = (u: { email: string; employee: Person | null }) => (u.employee ? ref(u.employee).fullName : u.email);
    return {
      ...dto,
      comments: comments.map((c) => ({ id: c.id, author: name(c.author), body: c.body, createdAt: c.createdAt.toISOString() })),
      attachments: attachments.map(
        (a): TaskAttachmentDto => ({
          id: a.id, name: a.name, url: a.url, isFile: !!a.storageKey, sizeBytes: a.sizeBytes, uploadedBy: name(a.uploadedBy), createdAt: a.createdAt.toISOString(),
        }),
      ),
      updates: updates.map((u) => this.updateDto(u)),
      canEdit: await this.canEdit(user, t),
      canUpdate: t.ownerId === user.employeeId,
    };
  }

  async create(user: RequestUser, dto: CreateTaskDto): Promise<TaskDetailDto> {
    if (!user.employeeId) throw new BadRequestException('Your login is not linked to an employee record.');
    const ownerId = dto.ownerId ?? user.employeeId;
    if (ownerId !== user.employeeId) {
      if (!hasPermission(user.roles, 'tasks.assign')) throw new ForbiddenException('You can only create tasks for yourself.');
      if (!(await this.access.canSeeEmployee(user, ownerId))) throw new BadRequestException('You can only assign tasks to people in your team.');
    }
    const owner = await this.prisma.employee.findUnique({ where: { id: ownerId }, select: { status: true } });
    if (!owner || owner.status !== 'ACTIVE') throw new BadRequestException('Tasks can only be assigned to active employees.');
    this.checkDates(dto.startDate, dto.dueDate);
    await this.checkProject(user, dto.projectId ?? null, dto.milestoneId ?? null);

    const t = await this.prisma.task.create({
      data: {
        title: dto.title.trim(),
        description: dto.description ?? null,
        projectId: dto.projectId ?? null,
        milestoneId: dto.milestoneId ?? null,
        ownerId,
        createdById: user.employeeId,
        priority: dto.priority ?? 'MEDIUM',
        startDate: toDate(dto.startDate) ?? null,
        dueDate: toDate(dto.dueDate) ?? null,
      },
    });
    if (t.projectId) await this.ensureMember(t.projectId, ownerId);
    await this.audit.log({ actorId: user.userId, action: 'task.create', entity: 'task', entityId: t.id, after: t });
    if (ownerId !== user.employeeId) {
      await this.notify.toEmployees([ownerId], {
        type: 'task.assigned',
        title: `New task #${t.number}: ${t.title}`,
        body: t.dueDate ? `Due ${isoDate(t.dueDate)}` : undefined,
        link: `/tasks/${t.id}`,
      });
    }
    return this.get(user, t.id);
  }

  async update(user: RequestUser, id: string, dto: UpdateTaskDto): Promise<TaskDetailDto> {
    const before = await this.mustEdit(user, id);
    const ownerId = dto.ownerId ?? before.ownerId;
    if (dto.ownerId && dto.ownerId !== before.ownerId) {
      if (dto.ownerId !== user.employeeId && !(await this.access.canSeeEmployee(user, dto.ownerId))) {
        throw new BadRequestException('You can only assign tasks to people in your team.');
      }
      const owner = await this.prisma.employee.findUnique({ where: { id: dto.ownerId }, select: { status: true } });
      if (!owner || owner.status !== 'ACTIVE') throw new BadRequestException('Tasks can only be assigned to active employees.');
    }
    this.checkDates(
      dto.startDate === undefined ? d(before.startDate) : dto.startDate,
      dto.dueDate === undefined ? d(before.dueDate) : dto.dueDate,
    );
    const projectId = dto.projectId === undefined ? before.projectId : dto.projectId;
    const milestoneId = dto.milestoneId === undefined ? (dto.projectId !== undefined && dto.projectId !== before.projectId ? null : before.milestoneId) : dto.milestoneId;
    if (dto.projectId !== undefined || dto.milestoneId !== undefined) await this.checkProject(user, projectId, milestoneId);

    const t = await this.prisma.task.update({
      where: { id },
      data: {
        title: dto.title?.trim(),
        description: dto.description,
        projectId,
        milestoneId,
        ownerId,
        priority: dto.priority,
        startDate: toDate(dto.startDate),
        dueDate: toDate(dto.dueDate),
      },
    });
    if (t.projectId) await this.ensureMember(t.projectId, ownerId);
    const { project: _p, owner: _o, createdBy: _c, milestone: _m, ...plainBefore } = before;
    await this.audit.log({ actorId: user.userId, action: 'task.update', entity: 'task', entityId: id, before: plainBefore, after: t });
    if (ownerId !== before.ownerId) {
      await this.notify.toEmployees([ownerId], { type: 'task.assigned', title: `Task #${t.number} was assigned to you: ${t.title}`, link: `/tasks/${id}` });
    } else if (ownerId !== user.employeeId && (dto.dueDate !== undefined && dto.dueDate !== d(before.dueDate))) {
      await this.notify.toEmployees([ownerId], { type: 'task.changed', title: `Due date changed on task #${t.number}`, body: dto.dueDate ?? 'No due date', link: `/tasks/${id}` });
    }
    return this.get(user, id);
  }

  async setStatus(user: RequestUser, id: string, dto: TaskStatusDto): Promise<TaskDetailDto> {
    const t = await this.findVisible(user, id);
    const isOwner = t.ownerId === user.employeeId;
    const editor = await this.canEdit(user, t);
    if (!isOwner && !editor) throw new ForbiddenException('Only the task owner or the person who assigned it can change its status.');
    if (!editor && !OWNER_TASK_STATUSES.includes(dto.status)) throw new ForbiddenException('Only the person who assigned this task can cancel it.');
    if (t.status === dto.status && !dto.note) return this.get(user, id);
    await this.applyStatus(id, t.status, dto.status);
    if (dto.note?.trim()) await this.prisma.taskComment.create({ data: { taskId: id, authorId: user.userId, body: dto.note.trim() } });
    await this.audit.log({ actorId: user.userId, action: 'task.status', entity: 'task', entityId: id, before: { status: t.status }, after: { status: dto.status, note: dto.note } });
    if (t.status !== dto.status) {
      const label = TASK_STATUS_LABELS[dto.status];
      const others = [t.ownerId, t.createdById].filter((x) => x && x !== user.employeeId);
      await this.notify.toEmployees(others, { type: 'task.status', title: `Task #${t.number} is now ${label}`, body: t.title, link: `/tasks/${id}` });
    }
    return this.get(user, id);
  }

  private async applyStatus(id: string, from: TaskStatus, to: TaskStatus, progress?: number) {
    await this.prisma.task.update({
      where: { id },
      data: {
        status: to,
        ...(to === 'COMPLETED' ? { progress: 100, completedAt: from === 'COMPLETED' ? undefined : new Date() } : { completedAt: null }),
        ...(progress !== undefined && to !== 'COMPLETED' ? { progress } : {}),
      },
    });
  }

  // ---------- comments and attachments ----------

  async comment(user: RequestUser, id: string, body: string): Promise<TaskDetailDto> {
    const t = await this.findVisible(user, id);
    await this.prisma.taskComment.create({ data: { taskId: id, authorId: user.userId, body: body.trim() } });
    const others = [t.ownerId, t.createdById].filter((x) => x && x !== user.employeeId);
    await this.notify.toEmployees(others, { type: 'task.comment', title: `New comment on task #${t.number}`, body: body.trim().slice(0, 140), link: `/tasks/${id}` });
    return this.get(user, id);
  }

  async attachFile(user: RequestUser, id: string, file: Express.Multer.File | undefined): Promise<TaskDetailDto> {
    await this.findVisible(user, id);
    if (!file) throw new BadRequestException('Please choose a file.');
    if (file.size > StorageService.MAX_BYTES) throw new BadRequestException('Files can be up to 10 MB.');
    const key = await this.storage.save(file.buffer);
    const a = await this.prisma.taskAttachment.create({
      data: { taskId: id, uploadedById: user.userId, name: file.originalname.slice(0, 200), storageKey: key, mimeType: file.mimetype, sizeBytes: file.size },
    });
    await this.audit.log({ actorId: user.userId, action: 'task.attach', entity: 'task', entityId: id, after: { attachmentId: a.id, name: a.name } });
    return this.get(user, id);
  }

  async attachLink(user: RequestUser, id: string, dto: LinkAttachmentDto): Promise<TaskDetailDto> {
    await this.findVisible(user, id);
    await this.prisma.taskAttachment.create({ data: { taskId: id, uploadedById: user.userId, name: dto.name.trim(), url: dto.url } });
    return this.get(user, id);
  }

  async download(user: RequestUser, attachmentId: string) {
    const a = await this.prisma.taskAttachment.findUnique({ where: { id: attachmentId } });
    if (!a || !a.storageKey) throw new NotFoundException('File not found');
    await this.findVisible(user, a.taskId);
    return { name: a.name, mimeType: a.mimeType ?? 'application/octet-stream', size: a.sizeBytes, stream: this.storage.stream(a.storageKey) };
  }

  async removeAttachment(user: RequestUser, attachmentId: string): Promise<TaskDetailDto> {
    const a = await this.prisma.taskAttachment.findUnique({ where: { id: attachmentId } });
    if (!a) throw new NotFoundException('Attachment not found');
    const t = await this.findVisible(user, a.taskId);
    if (a.uploadedById !== user.userId && !(await this.canEdit(user, t))) throw new ForbiddenException('Only the uploader or the task assigner can remove this.');
    await this.prisma.taskAttachment.delete({ where: { id: attachmentId } });
    if (a.storageKey) await this.storage.remove(a.storageKey);
    await this.audit.log({ actorId: user.userId, action: 'task.detach', entity: 'task', entityId: a.taskId, before: { attachmentId, name: a.name } });
    return this.get(user, a.taskId);
  }

  // ---------- daily updates ----------

  /** The owner's update for today. Posting again the same day replaces it. */
  async postUpdate(user: RequestUser, id: string, dto: DailyUpdateInput): Promise<TaskDetailDto> {
    const t = await this.findVisible(user, id);
    if (t.ownerId !== user.employeeId) throw new ForbiddenException('Only the task owner can post daily updates.');
    if (t.status === 'CANCELLED') throw new BadRequestException('This task was cancelled.');
    const today = dateOnly(await this.calendar.today());
    const data = {
      workDone: dto.workDone.trim(),
      nextSteps: dto.nextSteps?.trim() || null,
      blockers: dto.blockers?.trim() || null,
      status: dto.status,
      progress: dto.status === 'COMPLETED' ? 100 : dto.progress ?? null,
      hoursSpent: dto.hoursSpent ?? null,
      link: dto.link || null,
    };
    const existing = await this.prisma.taskUpdate.findUnique({ where: { taskId_employeeId_date: { taskId: id, employeeId: t.ownerId, date: today } } });
    await this.prisma.taskUpdate.upsert({
      where: { taskId_employeeId_date: { taskId: id, employeeId: t.ownerId, date: today } },
      create: { taskId: id, employeeId: t.ownerId, date: today, ...data },
      update: { ...data, review: 'PENDING', reviewNote: null, reviewedAt: null, reviewedById: null },
    });
    await this.applyStatus(id, t.status, dto.status, dto.progress);
    if (!existing && t.createdById && t.createdById !== user.employeeId) {
      await this.notify.toEmployees([t.createdById], {
        type: 'task.update',
        title: `${ref(t.owner).fullName} updated task #${t.number}`,
        body: data.blockers ? `Blocker: ${data.blockers.slice(0, 120)}` : TASK_STATUS_LABELS[dto.status],
        link: `/tasks/${id}`,
      });
    }
    return this.get(user, id);
  }

  async listUpdates(user: RequestUser, q: UpdateListQuery): Promise<DailyUpdateDto[]> {
    const today = await this.calendar.today();
    const to = q.to ?? today;
    const from = q.from ?? addDays(to, -13);
    if (from > to) throw new BadRequestException('"from" must be on or before "to".');
    const where: Prisma.TaskUpdateWhereInput = {
      AND: [
        { date: { gte: dateOnly(from), lte: dateOnly(to) } },
        q.view === 'review' ? { task: await this.manageWhere(user) } : { employeeId: user.employeeId ?? '__none__' },
        q.review ? { review: q.review } : {},
      ],
    };
    const rows = await this.prisma.taskUpdate.findMany({ where, include: updateInclude, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], take: 500 });
    return rows.map((u) => this.updateDto(u));
  }

  async review(user: RequestUser, updateId: string, dto: ReviewDto): Promise<DailyUpdateDto> {
    const u = await this.prisma.taskUpdate.findUnique({ where: { id: updateId } });
    if (!u) throw new NotFoundException('Update not found');
    const t = await this.findVisible(user, u.taskId).catch(() => {
      throw new NotFoundException('Update not found');
    });
    if (!(await this.canEdit(user, t))) throw new ForbiddenException('Only the person who assigned this task or their manager can review updates.');
    if (dto.decision === 'CLARIFY' && !dto.note?.trim()) throw new BadRequestException('Please say what needs clarifying.');
    const saved = await this.prisma.taskUpdate.update({
      where: { id: updateId },
      data: {
        review: dto.decision === 'ACCEPT' ? 'ACCEPTED' : 'CLARIFICATION',
        reviewNote: dto.note?.trim() || null,
        reviewedById: user.employeeId,
        reviewedAt: new Date(),
      },
      include: updateInclude,
    });
    await this.audit.log({ actorId: user.userId, action: 'task.update.review', entity: 'task_update', entityId: updateId, after: dto });
    await this.notify.toEmployees([u.employeeId], {
      type: 'task.review',
      title: dto.decision === 'ACCEPT' ? `Your update on task #${t.number} was accepted` : `Clarification needed on task #${t.number}`,
      body: dto.note?.trim() || undefined,
      link: `/tasks/${t.id}`,
    });
    return this.updateDto(saved);
  }

  // ---------- helpers ----------

  private async checkProject(user: RequestUser, projectId: string | null, milestoneId: string | null) {
    if (milestoneId && !projectId) throw new BadRequestException('Pick a project before choosing a milestone.');
    if (!projectId) return;
    const ids = await this.access.visibleEmployeeIds(user);
    const me = user.employeeId ?? '__none__';
    const p = await this.prisma.project.findFirst({
      where: {
        id: projectId,
        ...(ids === null ? {} : { OR: [{ ownerId: { in: ids } }, { members: { some: { employeeId: { in: [...ids, me] } } } }] }),
      },
      select: { id: true, status: true },
    });
    if (!p) throw new BadRequestException('Project not found.');
    if (p.status === 'COMPLETED' || p.status === 'CANCELLED') throw new BadRequestException('This project is closed.');
    if (milestoneId) {
      const m = await this.prisma.milestone.findFirst({ where: { id: milestoneId, projectId } });
      if (!m) throw new BadRequestException('That milestone is not part of this project.');
    }
  }

  private async ensureMember(projectId: string, employeeId: string) {
    await this.prisma.projectMember.upsert({
      where: { projectId_employeeId: { projectId, employeeId } },
      create: { projectId, employeeId },
      update: {},
    });
  }

  private checkDates(start?: string | null, due?: string | null) {
    if (start && due && due < start) throw new BadRequestException('Due date must be on or after the start date.');
  }
}
