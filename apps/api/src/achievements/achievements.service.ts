import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { hasPermission, type AchievementDto } from '@bts/shared';
import { AccessService } from '../access/access.service';
import { WorkCalendarService } from '../attendance/work-calendar.service';
import { AuditService } from '../audit/audit.service';
import type { RequestUser } from '../common/request-user';
import { dateOnly, isoDate } from '../common/time/tz';
import { ref } from '../kpi/kpi.service';
import { NotificationsService } from '../notifications/notifications.module';
import { PrismaService } from '../prisma/prisma.service';
import { AchievementDecisionDto, AchievementListQuery, CreateAchievementDto, UpdateAchievementDto } from './achievements.dto';

const person = { select: { id: true, firstName: true, lastName: true, employeeCode: true } } as const;
const include = {
  employee: { select: { ...person.select, department: { select: { name: true } } } },
  createdBy: person,
  reviewedBy: person,
} satisfies Prisma.AchievementInclude;
type Row = Prisma.AchievementGetPayload<{ include: typeof include }>;

@Injectable()
export class AchievementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly calendar: WorkCalendarService,
    private readonly audit: AuditService,
    private readonly notify: NotificationsService,
  ) {}

  private async canReview(user: RequestUser, employeeId: string) {
    if (!hasPermission(user.roles, 'achievements.review') || employeeId === user.employeeId) return false;
    return this.access.canSeeEmployee(user, employeeId);
  }

  /** Approved achievements are public recognition; the rest is visible to the employee, the creator and reviewers in scope. */
  private async visibleWhere(user: RequestUser): Promise<Prisma.AchievementWhereInput> {
    const me = user.employeeId ?? '__none__';
    const ids = await this.access.visibleEmployeeIds(user);
    return { OR: [{ status: 'APPROVED' }, { employeeId: me }, { createdById: me }, ...(ids === null ? [{}] : [{ employeeId: { in: ids } }])] };
  }

  private async toDtos(user: RequestUser, rows: Row[]): Promise<AchievementDto[]> {
    const out: AchievementDto[] = [];
    for (const a of rows) {
      const canReview = await this.canReview(user, a.employeeId);
      out.push({
        id: a.id,
        employee: { ...ref(a.employee), department: a.employee.department?.name ?? null },
        createdBy: a.createdBy ? ref(a.createdBy) : null,
        title: a.title,
        description: a.description,
        category: a.category,
        date: isoDate(a.date),
        evidenceLink: a.evidenceLink,
        status: a.status,
        reviewedBy: a.reviewedBy ? ref(a.reviewedBy) : null,
        reviewNote: a.reviewNote,
        reviewedAt: a.reviewedAt?.toISOString() ?? null,
        createdAt: a.createdAt.toISOString(),
        canReview,
        canEdit: canReview || (a.status === 'PENDING' && (a.createdById === user.employeeId || a.employeeId === user.employeeId)),
      });
    }
    return out;
  }

  async list(user: RequestUser, q: AchievementListQuery): Promise<AchievementDto[]> {
    const me = user.employeeId ?? '__none__';
    const view = q.view ?? 'wall';
    let viewWhere: Prisma.AchievementWhereInput = {};
    if (view === 'mine') viewWhere = { employeeId: me };
    if (view === 'wall') viewWhere = { status: 'APPROVED' };
    if (view === 'team' || view === 'review') {
      const ids = await this.access.visibleEmployeeIds(user);
      viewWhere = { employeeId: ids === null ? { not: me } : { in: ids.filter((i) => i !== me) } };
      if (view === 'review') {
        if (!hasPermission(user.roles, 'achievements.review')) return [];
        viewWhere = { AND: [viewWhere, { status: 'PENDING' }] };
      }
    }
    const rows = await this.prisma.achievement.findMany({
      where: {
        AND: [
          await this.visibleWhere(user),
          viewWhere,
          q.employeeId ? { employeeId: q.employeeId } : {},
          q.status ? { status: q.status } : {},
          q.from ? { date: { gte: dateOnly(q.from) } } : {},
          q.to ? { date: { lte: dateOnly(q.to) } } : {},
        ],
      },
      include,
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      take: 300,
    });
    return this.toDtos(user, rows);
  }

  private async find(user: RequestUser, id: string) {
    const a = await this.prisma.achievement.findFirst({ where: { AND: [{ id }, await this.visibleWhere(user)] }, include });
    if (!a) throw new NotFoundException('Achievement not found');
    return a;
  }

  async create(user: RequestUser, dto: CreateAchievementDto): Promise<AchievementDto> {
    if (!user.employeeId) throw new BadRequestException('Your login is not linked to an employee record.');
    const employeeId = dto.employeeId ?? user.employeeId;
    const forOther = employeeId !== user.employeeId;
    if (forOther && !(await this.canReview(user, employeeId))) throw new ForbiddenException('You can add achievements for yourself, or for your team if you review achievements.');
    if (dto.date > (await this.calendar.today())) throw new BadRequestException('The date cannot be in the future.');
    // A reviewer recording someone's achievement validates it at the same time.
    const a = await this.prisma.achievement.create({
      data: {
        employeeId, createdById: user.employeeId, title: dto.title.trim(), description: dto.description?.trim() || null,
        category: dto.category ?? 'OTHER', date: dateOnly(dto.date), evidenceLink: dto.evidenceLink || null,
        ...(forOther ? { status: 'APPROVED' as const, reviewedById: user.employeeId, reviewedAt: new Date() } : {}),
      },
      include,
    });
    await this.audit.log({ actorId: user.userId, action: 'achievement.create', entity: 'achievement', entityId: a.id, after: dto });
    if (forOther) {
      await this.notify.toEmployees([employeeId], { type: 'achievement.added', title: `Recognition: ${a.title}`, body: `Added by ${ref(a.createdBy!).fullName}`, link: '/achievements' });
    } else {
      const emp = await this.prisma.employee.findUnique({ where: { id: employeeId }, select: { reportingManagerId: true } });
      const n = { type: 'achievement.submitted', title: `${ref(a.employee).fullName} submitted an achievement`, body: a.title, link: '/achievements?tab=review' };
      if (emp?.reportingManagerId) await this.notify.toEmployees([emp.reportingManagerId], n);
      else await this.notify.toRole('HR_ADMIN', n);
    }
    return (await this.toDtos(user, [a]))[0];
  }

  async update(user: RequestUser, id: string, dto: UpdateAchievementDto): Promise<AchievementDto> {
    const a = await this.find(user, id);
    const [cur] = await this.toDtos(user, [a]);
    if (!cur.canEdit) throw new ForbiddenException('You cannot edit this achievement.');
    if (dto.date && dto.date > (await this.calendar.today())) throw new BadRequestException('The date cannot be in the future.');
    const saved = await this.prisma.achievement.update({
      where: { id },
      data: { ...dto, title: dto.title?.trim(), date: dto.date ? dateOnly(dto.date) : undefined, evidenceLink: dto.evidenceLink === '' ? null : dto.evidenceLink },
      include,
    });
    await this.audit.log({ actorId: user.userId, action: 'achievement.update', entity: 'achievement', entityId: id, before: a, after: dto });
    return (await this.toDtos(user, [saved]))[0];
  }

  async decide(user: RequestUser, id: string, dto: AchievementDecisionDto): Promise<AchievementDto> {
    const a = await this.find(user, id);
    if (!(await this.canReview(user, a.employeeId))) throw new ForbiddenException('You cannot review this achievement.');
    if (a.status !== 'PENDING') throw new BadRequestException('This achievement has already been reviewed.');
    if (dto.decision === 'REJECT' && !dto.note?.trim()) throw new BadRequestException('Please give a reason.');
    const saved = await this.prisma.achievement.update({
      where: { id },
      data: { status: dto.decision === 'APPROVE' ? 'APPROVED' : 'REJECTED', reviewedById: user.employeeId, reviewedAt: new Date(), reviewNote: dto.note?.trim() || null },
      include,
    });
    await this.audit.log({ actorId: user.userId, action: `achievement.${dto.decision.toLowerCase()}`, entity: 'achievement', entityId: id, after: dto });
    await this.notify.toEmployees([a.employeeId], {
      type: 'achievement.reviewed',
      title: dto.decision === 'APPROVE' ? `Your achievement was approved: ${a.title}` : `Your achievement was not approved: ${a.title}`,
      body: dto.note?.trim() || undefined,
      link: '/achievements',
    });
    return (await this.toDtos(user, [saved]))[0];
  }

  async remove(user: RequestUser, id: string) {
    const a = await this.find(user, id);
    const [cur] = await this.toDtos(user, [a]);
    if (!cur.canEdit) throw new ForbiddenException('You cannot delete this achievement.');
    await this.prisma.achievement.delete({ where: { id } });
    await this.audit.log({ actorId: user.userId, action: 'achievement.delete', entity: 'achievement', entityId: id, before: a });
  }
}
