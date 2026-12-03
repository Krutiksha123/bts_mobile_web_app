import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { hasPermission, type MilestoneDto, type ProjectDto, type ProjectProgress, type ProjectSummaryDto } from '@bts/shared';
import { AccessService } from '../access/access.service';
import { WorkCalendarService } from '../attendance/work-calendar.service';
import { AuditService } from '../audit/audit.service';
import type { RequestUser } from '../common/request-user';
import { dateOnly, isoDate } from '../common/time/tz';
import { NotificationsService } from '../notifications/notifications.module';
import { PrismaService } from '../prisma/prisma.service';
import { CreateMilestoneDto, CreateProjectDto, ProjectListQuery, SetMembersDto, UpdateMilestoneDto, UpdateProjectDto } from './projects.dto';

const person = { select: { id: true, firstName: true, lastName: true, employeeCode: true } } as const;
const ref = (e: { id: string; firstName: string; lastName: string; employeeCode: string } | null) =>
  e ? { id: e.id, fullName: `${e.firstName} ${e.lastName}`, employeeCode: e.employeeCode } : null;
const d = (x: Date | null) => (x ? isoDate(x) : null);
const toDate = (s: string | null | undefined) => (s === undefined ? undefined : s ? dateOnly(s) : null);

@Injectable()
export class ProjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly calendar: WorkCalendarService,
    private readonly audit: AuditService,
    private readonly notify: NotificationsService,
  ) {}

  /** Projects a user can see: company scope sees all; others see projects they own, belong to, or whose owner or members are in their scope. */
  async visibleWhere(user: RequestUser): Promise<Prisma.ProjectWhereInput> {
    const ids = await this.access.visibleEmployeeIds(user);
    if (ids === null) return {};
    return { OR: [{ ownerId: { in: ids } }, { members: { some: { employeeId: { in: ids } } } }] };
  }

  async list(user: RequestUser, q: ProjectListQuery): Promise<ProjectSummaryDto[]> {
    const where: Prisma.ProjectWhereInput = {
      AND: [
        await this.visibleWhere(user),
        q.status ? { status: q.status } : {},
        q.mine === 'true' && user.employeeId
          ? { OR: [{ ownerId: user.employeeId }, { members: { some: { employeeId: user.employeeId } } }] }
          : {},
      ],
    };
    const rows = await this.prisma.project.findMany({
      where,
      include: { owner: person, _count: { select: { members: true } } },
      orderBy: [{ status: 'asc' }, { name: 'asc' }],
    });
    const progress = await this.progressFor(rows.map((r) => r.id));
    return rows.map((p) => ({
      id: p.id, code: p.code, name: p.name, client: p.client, status: p.status, owner: ref(p.owner),
      startDate: d(p.startDate), endDate: d(p.endDate), memberCount: p._count.members, progress: progress.get(p.id)!,
    }));
  }

  async get(user: RequestUser, id: string): Promise<ProjectDto> {
    const p = await this.prisma.project.findFirst({
      where: { AND: [{ id }, await this.visibleWhere(user)] },
      include: {
        owner: person,
        members: { include: { employee: person }, orderBy: { addedAt: 'asc' } },
        milestones: { orderBy: [{ sortOrder: 'asc' }, { dueDate: 'asc' }], include: { tasks: { select: { status: true } } } },
      },
    });
    if (!p) throw new NotFoundException('Project not found');
    const today = await this.calendar.today();
    const progress = (await this.progressFor([p.id])).get(p.id)!;
    const milestones: MilestoneDto[] = p.milestones.map((m) => ({
      id: m.id,
      title: m.title,
      dueDate: d(m.dueDate),
      completedAt: m.completedAt?.toISOString() ?? null,
      delayed: !m.completedAt && !!m.dueDate && isoDate(m.dueDate) < today,
      taskCount: m.tasks.filter((t) => t.status !== 'CANCELLED').length,
      completedTaskCount: m.tasks.filter((t) => t.status === 'COMPLETED').length,
    }));
    return {
      id: p.id, code: p.code, name: p.name, client: p.client, description: p.description, status: p.status,
      owner: ref(p.owner), startDate: d(p.startDate), endDate: d(p.endDate), memberCount: p.members.length, progress,
      members: p.members.map((m) => ({ ...ref(m.employee)!, role: m.role })),
      milestones,
      canManage: await this.canManage(user, p),
    };
  }

  async create(user: RequestUser, dto: CreateProjectDto): Promise<ProjectDto> {
    this.checkDates(dto.startDate, dto.endDate);
    const ownerId = dto.ownerId ?? user.employeeId;
    if (ownerId && !(await this.access.canSeeEmployee(user, ownerId))) throw new BadRequestException('You can only make someone in your team the project owner.');
    try {
      const p = await this.prisma.project.create({
        data: {
          code: dto.code, name: dto.name.trim(), client: dto.client ?? null, description: dto.description ?? null,
          ownerId: ownerId ?? null, startDate: toDate(dto.startDate) ?? null, endDate: toDate(dto.endDate) ?? null,
          status: dto.status ?? 'PLANNED',
          ...(ownerId ? { members: { create: [{ employeeId: ownerId, role: 'Owner' }] } } : {}),
        },
      });
      await this.audit.log({ actorId: user.userId, action: 'project.create', entity: 'project', entityId: p.id, after: p });
      return this.get(user, p.id);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ConflictException('A project with this code already exists');
      throw e;
    }
  }

  async update(user: RequestUser, id: string, dto: UpdateProjectDto): Promise<ProjectDto> {
    const before = await this.mustManage(user, id);
    this.checkDates(dto.startDate === undefined ? d(before.startDate) : dto.startDate, dto.endDate === undefined ? d(before.endDate) : dto.endDate);
    if (dto.ownerId && !(await this.access.canSeeEmployee(user, dto.ownerId))) throw new BadRequestException('You can only make someone in your team the project owner.');
    try {
      const p = await this.prisma.project.update({
        where: { id },
        data: {
          code: dto.code, name: dto.name?.trim(), client: dto.client, description: dto.description, ownerId: dto.ownerId,
          startDate: toDate(dto.startDate), endDate: toDate(dto.endDate), status: dto.status,
        },
      });
      await this.audit.log({ actorId: user.userId, action: 'project.update', entity: 'project', entityId: id, before, after: p });
      return this.get(user, id);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ConflictException('A project with this code already exists');
      throw e;
    }
  }

  async setMembers(user: RequestUser, id: string, dto: SetMembersDto): Promise<ProjectDto> {
    const p = await this.mustManage(user, id);
    const before = await this.prisma.projectMember.findMany({ where: { projectId: id } });
    const added = dto.members.filter((m) => !before.some((b) => b.employeeId === m.employeeId)).map((m) => m.employeeId);
    const emps = await this.prisma.employee.count({ where: { id: { in: dto.members.map((m) => m.employeeId) }, status: 'ACTIVE' } });
    if (emps !== dto.members.length) throw new BadRequestException('Every member must be an active employee.');
    await this.prisma.$transaction([
      this.prisma.projectMember.deleteMany({ where: { projectId: id } }),
      this.prisma.projectMember.createMany({ data: dto.members.map((m) => ({ projectId: id, employeeId: m.employeeId, role: m.role ?? null })) }),
    ]);
    await this.audit.log({ actorId: user.userId, action: 'project.members', entity: 'project', entityId: id, before: before.map((b) => b.employeeId), after: dto.members.map((m) => m.employeeId) });
    await this.notify.toEmployees(added, { type: 'project.added', title: `You were added to project ${p.name}`, link: `/projects/${id}` });
    return this.get(user, id);
  }

  async addMilestone(user: RequestUser, projectId: string, dto: CreateMilestoneDto): Promise<ProjectDto> {
    await this.mustManage(user, projectId);
    await this.prisma.milestone.create({ data: { projectId, title: dto.title.trim(), dueDate: toDate(dto.dueDate) ?? null, sortOrder: dto.sortOrder ?? 0 } });
    return this.get(user, projectId);
  }

  async updateMilestone(user: RequestUser, id: string, dto: UpdateMilestoneDto): Promise<ProjectDto> {
    const m = await this.prisma.milestone.findUnique({ where: { id } });
    if (!m) throw new NotFoundException('Milestone not found');
    await this.mustManage(user, m.projectId);
    await this.prisma.milestone.update({
      where: { id },
      data: {
        title: dto.title?.trim(), dueDate: toDate(dto.dueDate), sortOrder: dto.sortOrder,
        ...(dto.done === undefined ? {} : { completedAt: dto.done ? new Date() : null }),
      },
    });
    await this.audit.log({ actorId: user.userId, action: 'milestone.update', entity: 'milestone', entityId: id, after: dto });
    return this.get(user, m.projectId);
  }

  async removeMilestone(user: RequestUser, id: string): Promise<ProjectDto> {
    const m = await this.prisma.milestone.findUnique({ where: { id } });
    if (!m) throw new NotFoundException('Milestone not found');
    await this.mustManage(user, m.projectId);
    await this.prisma.milestone.delete({ where: { id } });
    return this.get(user, m.projectId);
  }

  /** Progress from linked tasks and milestones, computed on read so it is always current. */
  async progressFor(projectIds: string[]): Promise<Map<string, ProjectProgress>> {
    const today = dateOnly(await this.calendar.today());
    const [tasks, overdue, milestones] = await Promise.all([
      this.prisma.task.groupBy({ by: ['projectId', 'status'], where: { projectId: { in: projectIds } }, _count: true }),
      this.prisma.task.groupBy({
        by: ['projectId'],
        where: { projectId: { in: projectIds }, dueDate: { lt: today }, status: { notIn: ['COMPLETED', 'CANCELLED'] } },
        _count: true,
      }),
      this.prisma.milestone.findMany({ where: { projectId: { in: projectIds } }, select: { projectId: true, completedAt: true, dueDate: true } }),
    ]);
    const out = new Map<string, ProjectProgress>();
    for (const id of projectIds) {
      const t = tasks.filter((x) => x.projectId === id);
      const n = (...s: string[]) => t.filter((x) => s.includes(x.status)).reduce((a, x) => a + x._count, 0);
      const total = t.reduce((a, x) => a + x._count, 0);
      const cancelled = n('CANCELLED');
      const completed = n('COMPLETED');
      const ms = milestones.filter((m) => m.projectId === id);
      out.set(id, {
        totalTasks: total - cancelled,
        completedTasks: completed,
        openTasks: n('NOT_STARTED', 'IN_PROGRESS', 'BLOCKED', 'SUBMITTED'),
        blockedTasks: n('BLOCKED'),
        overdueTasks: overdue.find((o) => o.projectId === id)?._count ?? 0,
        percent: total - cancelled > 0 ? Math.round((completed / (total - cancelled)) * 100) : null,
        milestonesDone: ms.filter((m) => m.completedAt).length,
        milestonesTotal: ms.length,
        delayedMilestones: ms.filter((m) => !m.completedAt && m.dueDate && m.dueDate < today).length,
      });
    }
    return out;
  }

  async isMember(projectId: string, employeeId: string | null) {
    if (!employeeId) return false;
    const p = await this.prisma.project.findFirst({
      where: { id: projectId, OR: [{ ownerId: employeeId }, { members: { some: { employeeId } } }] },
      select: { id: true },
    });
    return !!p;
  }

  private async canManage(user: RequestUser, p: { ownerId: string | null }) {
    if (!hasPermission(user.roles, 'projects.manage') && p.ownerId !== user.employeeId) return false;
    if (p.ownerId === user.employeeId) return true;
    if (user.scope === 'COMPANY') return true;
    return !!p.ownerId && (await this.access.canSeeEmployee(user, p.ownerId));
  }

  private async mustManage(user: RequestUser, id: string) {
    const p = await this.prisma.project.findUnique({ where: { id } });
    if (!p) throw new NotFoundException('Project not found');
    if (!(await this.canManage(user, p))) throw new ForbiddenException('Only the project owner or their manager can change this project.');
    return p;
  }

  private checkDates(start?: string | null, end?: string | null) {
    if (start && end && end < start) throw new BadRequestException('End date must be on or after the start date.');
  }
}
