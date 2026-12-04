import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type PerformanceReview } from '@prisma/client';
import { hasPermission, kpiPercent, weightedKpiScore, type MeasuredSummary, type ReviewDto, type TaskStatus } from '@bts/shared';
import { AccessService } from '../access/access.service';
import { WorkCalendarService } from '../attendance/work-calendar.service';
import { AuditService } from '../audit/audit.service';
import type { RequestUser } from '../common/request-user';
import { addDays, dateOnly, isoDate, zonedToUtc } from '../common/time/tz';
import { ref } from '../kpi/kpi.service';
import { NotificationsService } from '../notifications/notifications.module';
import { PrismaService } from '../prisma/prisma.service';
import { AcknowledgeDto, CreateReviewDto, ReviewListQuery, UpdateReviewDto } from './performance.dto';

const person = { select: { id: true, firstName: true, lastName: true, employeeCode: true } } as const;
const include = { employee: person, reviewer: person } satisfies Prisma.PerformanceReviewInclude;
type Row = Prisma.PerformanceReviewGetPayload<{ include: typeof include }>;

@Injectable()
export class PerformanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly calendar: WorkCalendarService,
    private readonly audit: AuditService,
    private readonly notify: NotificationsService,
  ) {}

  /** Reviewers see reviews of people in their scope (and ones they wrote); everyone sees their own. */
  private async visibleWhere(user: RequestUser): Promise<Prisma.PerformanceReviewWhereInput> {
    const me = user.employeeId ?? '__none__';
    if (!hasPermission(user.roles, 'performance.review')) return { employeeId: me };
    const ids = await this.access.visibleEmployeeIds(user);
    if (ids === null) return {};
    return { OR: [{ employeeId: { in: ids } }, { reviewerId: me }] };
  }

  private async canEdit(user: RequestUser, r: { employeeId: string }) {
    if (!hasPermission(user.roles, 'performance.review') || r.employeeId === user.employeeId) return false;
    return this.access.canSeeEmployee(user, r.employeeId);
  }

  private async find(user: RequestUser, id: string) {
    const r = await this.prisma.performanceReview.findFirst({ where: { AND: [{ id }, await this.visibleWhere(user)] }, include });
    if (!r) throw new NotFoundException('Review not found');
    return r;
  }

  private async toDto(user: RequestUser, r: Row, withMeasured: boolean): Promise<ReviewDto> {
    const isMine = r.employeeId === user.employeeId;
    const canEdit = await this.canEdit(user, r);
    // The employee sees the manager's assessment only once it is shared, and never the private notes.
    const hidden = isMine && r.status === 'DRAFT';
    let measured = (r.measured as unknown as MeasuredSummary | null) ?? null;
    if (withMeasured && !measured) measured = await this.measured(r.employeeId, isoDate(r.periodStart), isoDate(r.periodEnd));
    return {
      id: r.id,
      employee: ref(r.employee),
      reviewer: r.reviewer ? ref(r.reviewer) : null,
      periodLabel: r.periodLabel,
      periodStart: isoDate(r.periodStart),
      periodEnd: isoDate(r.periodEnd),
      dueDate: r.dueDate ? isoDate(r.dueDate) : null,
      status: r.status,
      rating: hidden ? null : r.rating,
      strengths: hidden ? null : r.strengths,
      improvements: hidden ? null : r.improvements,
      feedback: hidden ? null : r.feedback,
      privateNotes: canEdit ? r.privateNotes : null,
      selfAssessment: r.selfAssessment,
      employeeNote: r.employeeNote,
      measured: withMeasured ? measured : null,
      sharedAt: r.sharedAt?.toISOString() ?? null,
      acknowledgedAt: r.acknowledgedAt?.toISOString() ?? null,
      updatedAt: r.updatedAt.toISOString(),
      canEdit: canEdit && r.status === 'DRAFT',
      isMine,
    };
  }

  async list(user: RequestUser, q: ReviewListQuery): Promise<ReviewDto[]> {
    const me = user.employeeId ?? '__none__';
    const rows = await this.prisma.performanceReview.findMany({
      where: {
        AND: [
          await this.visibleWhere(user),
          q.view === 'team' ? { employeeId: { not: me } } : q.employeeId ? {} : { employeeId: me },
          q.employeeId ? { employeeId: q.employeeId } : {},
          q.status ? { status: q.status } : {},
          q.periodLabel ? { periodLabel: q.periodLabel } : {},
        ],
      },
      include,
      orderBy: [{ periodEnd: 'desc' }, { createdAt: 'desc' }],
      take: 500,
    });
    return Promise.all(rows.map((r) => this.toDto(user, r, false)));
  }

  async get(user: RequestUser, id: string): Promise<ReviewDto> {
    return this.toDto(user, await this.find(user, id), true);
  }

  async preview(user: RequestUser, employeeId: string, from: string, to: string): Promise<MeasuredSummary> {
    if (employeeId !== user.employeeId && !(await this.canEdit(user, { employeeId }))) throw new NotFoundException('Employee not found');
    if (to < from) throw new BadRequestException('"to" must be on or after "from".');
    return this.measured(employeeId, from, to);
  }

  async create(user: RequestUser, dto: CreateReviewDto): Promise<ReviewDto> {
    if (!(await this.canEdit(user, dto))) throw new BadRequestException('You can only review people in your team.');
    if (dto.periodEnd < dto.periodStart) throw new BadRequestException('The period must end on or after it starts.');
    try {
      const r = await this.prisma.performanceReview.create({
        data: {
          employeeId: dto.employeeId, reviewerId: user.employeeId, periodLabel: dto.periodLabel.trim(),
          periodStart: dateOnly(dto.periodStart), periodEnd: dateOnly(dto.periodEnd), dueDate: dto.dueDate ? dateOnly(dto.dueDate) : null,
        },
        include,
      });
      await this.audit.log({ actorId: user.userId, action: 'review.create', entity: 'performance_review', entityId: r.id, after: dto });
      await this.notify.toEmployees([dto.employeeId], {
        type: 'review.started',
        title: `Your ${r.periodLabel} performance review has started`,
        body: 'You can add a self-assessment before your manager shares the review.',
        link: `/performance/${r.id}`,
      });
      return this.toDto(user, r, true);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ConflictException('This employee already has a review for that period.');
      throw e;
    }
  }

  async update(user: RequestUser, id: string, dto: UpdateReviewDto): Promise<ReviewDto> {
    const r = await this.find(user, id);
    if (!(await this.canEdit(user, r))) throw new ForbiddenException('Only the employee\'s manager can edit this review.');
    if (r.status !== 'DRAFT') throw new BadRequestException('This review has been shared and can no longer be edited.');
    const saved = await this.prisma.performanceReview.update({
      where: { id },
      data: { ...dto, dueDate: dto.dueDate === undefined ? undefined : dto.dueDate ? dateOnly(dto.dueDate) : null, reviewerId: r.reviewerId ?? user.employeeId },
      include,
    });
    await this.audit.log({ actorId: user.userId, action: 'review.update', entity: 'performance_review', entityId: id, after: { ...dto, privateNotes: dto.privateNotes === undefined ? undefined : '(changed)' } });
    return this.toDto(user, saved, true);
  }

  async selfAssess(user: RequestUser, id: string, text: string): Promise<ReviewDto> {
    const r = await this.find(user, id);
    if (r.employeeId !== user.employeeId) throw new ForbiddenException('Only the employee can write the self-assessment.');
    if (r.status !== 'DRAFT') throw new BadRequestException('The review has already been shared.');
    const saved = await this.prisma.performanceReview.update({ where: { id }, data: { selfAssessment: text.trim() }, include });
    if (r.reviewerId) await this.notify.toEmployees([r.reviewerId], { type: 'review.self', title: `${ref(r.employee).fullName} added a self-assessment`, body: r.periodLabel, link: `/performance/${id}` });
    return this.toDto(user, saved, true);
  }

  /** Share with the employee. Freezes the measured data so the review keeps what it was based on. */
  async share(user: RequestUser, id: string): Promise<ReviewDto> {
    const r = await this.find(user, id);
    if (!(await this.canEdit(user, r))) throw new ForbiddenException('Only the employee\'s manager can share this review.');
    if (r.status !== 'DRAFT') throw new BadRequestException('This review is already shared.');
    if (!r.rating || !r.feedback?.trim()) throw new BadRequestException('Add a rating and feedback before sharing.');
    const measured = await this.measured(r.employeeId, isoDate(r.periodStart), isoDate(r.periodEnd));
    const saved = await this.prisma.performanceReview.update({
      where: { id },
      data: { status: 'SHARED', sharedAt: new Date(), measured: measured as unknown as Prisma.InputJsonValue, reviewerId: r.reviewerId ?? user.employeeId },
      include,
    });
    await this.audit.log({ actorId: user.userId, action: 'review.share', entity: 'performance_review', entityId: id, after: { rating: r.rating } });
    await this.notify.toEmployees([r.employeeId], { type: 'review.shared', title: `Your ${r.periodLabel} performance review is ready`, link: `/performance/${id}` });
    return this.toDto(user, saved, true);
  }

  async acknowledge(user: RequestUser, id: string, dto: AcknowledgeDto): Promise<ReviewDto> {
    const r = await this.find(user, id);
    if (r.employeeId !== user.employeeId) throw new ForbiddenException('Only the employee can acknowledge their review.');
    if (r.status !== 'SHARED') throw new BadRequestException(r.status === 'DRAFT' ? 'This review has not been shared yet.' : 'Already acknowledged.');
    const saved = await this.prisma.performanceReview.update({
      where: { id },
      data: { status: 'ACKNOWLEDGED', acknowledgedAt: new Date(), employeeNote: dto.note?.trim() || null },
      include,
    });
    await this.audit.log({ actorId: user.userId, action: 'review.acknowledge', entity: 'performance_review', entityId: id });
    if (r.reviewerId) await this.notify.toEmployees([r.reviewerId], { type: 'review.acknowledged', title: `${ref(r.employee).fullName} acknowledged their review`, body: dto.note?.trim() || undefined, link: `/performance/${id}` });
    return this.toDto(user, saved, true);
  }

  async remove(user: RequestUser, id: string) {
    const r = await this.find(user, id);
    if (!(await this.canEdit(user, r))) throw new ForbiddenException('Only the employee\'s manager can delete this review.');
    if (r.status !== 'DRAFT') throw new BadRequestException('Shared reviews cannot be deleted.');
    await this.prisma.performanceReview.delete({ where: { id } });
    await this.audit.log({ actorId: user.userId, action: 'review.delete', entity: 'performance_review', entityId: id, before: r });
  }

  /** Draft reviews due within 3 days get one reminder to the reviewer. */
  async dueReminders(): Promise<number> {
    const today = await this.calendar.today();
    const rows: PerformanceReview[] = await this.prisma.performanceReview.findMany({
      where: { status: 'DRAFT', reminderSentAt: null, dueDate: { lte: dateOnly(addDays(today, 3)) }, reviewerId: { not: null } },
    });
    for (const r of rows) {
      await this.notify.toEmployees([r.reviewerId], {
        type: 'review.due',
        title: `Performance review due ${isoDate(r.dueDate!)}`,
        body: `${r.periodLabel} review is still a draft`,
        link: `/performance/${r.id}`,
      });
      await this.prisma.performanceReview.update({ where: { id: r.id }, data: { reminderSentAt: new Date() } });
    }
    return rows.length;
  }

  // ---------------------------------------------------------------- measured data

  /** What the records say for the period: KPI results, task delivery, daily updates, projects and achievements. */
  async measured(employeeId: string, from: string, to: string): Promise<MeasuredSummary> {
    const tz = await this.calendar.timezone();
    const today = await this.calendar.today();
    const start = zonedToUtc(from, '00:00', tz);
    const end = zonedToUtc(addDays(to, 1), '00:00', tz);

    const [kpis, tasks, updates, achievements] = await Promise.all([
      this.prisma.employeeKpi.findMany({
        where: { employeeId, periodStart: { lte: dateOnly(to) }, periodEnd: { gte: dateOnly(from) } },
        include: { updates: { where: { date: { lte: dateOnly(to) } }, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], take: 1 } },
        orderBy: { title: 'asc' },
      }),
      this.prisma.task.findMany({
        where: {
          ownerId: employeeId,
          createdAt: { lt: end },
          OR: [{ completedAt: null, status: { not: 'CANCELLED' } }, { completedAt: { gte: start } }],
        },
        select: { status: true, dueDate: true, completedAt: true, project: { select: { id: true, code: true, name: true } } },
      }),
      this.prisma.taskUpdate.findMany({
        where: { employeeId, date: { gte: dateOnly(from), lte: dateOnly(to) } },
        select: { review: true, hoursSpent: true },
      }),
      this.prisma.achievement.findMany({
        where: { employeeId, status: 'APPROVED', date: { gte: dateOnly(from), lte: dateOnly(to) } },
        select: { id: true, title: true, date: true },
        orderBy: { date: 'asc' },
      }),
    ]);

    const kpiRows = kpis.map((k) => {
      const actual = k.updates[0] ? Number(k.updates[0].value) : null;
      return { id: k.id, title: k.title, target: Number(k.target), actual, percent: kpiPercent(k.direction, Number(k.target), actual), weightage: k.weightage, unit: k.unit };
    });
    const completed = tasks.filter((t) => t.completedAt && t.completedAt >= start && t.completedAt < end);
    const localDay = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(d);
    const cutoff = to < today ? to : today;
    const byStatus: Partial<Record<TaskStatus, number>> = {};
    for (const t of tasks) byStatus[t.status] = (byStatus[t.status] ?? 0) + 1;
    const projects = new Map<string, { id: string; code: string; name: string; tasksCompleted: number }>();
    for (const t of completed) {
      if (!t.project) continue;
      const p = projects.get(t.project.id) ?? { ...t.project, tasksCompleted: 0 };
      p.tasksCompleted++;
      projects.set(p.id, p);
    }
    return {
      periodStart: from,
      periodEnd: to,
      kpiScore: weightedKpiScore(kpiRows),
      kpis: kpiRows,
      tasks: {
        assigned: tasks.filter((t) => t.status !== 'CANCELLED').length,
        completed: completed.length,
        completedOnTime: completed.filter((t) => !t.dueDate || localDay(t.completedAt!) <= isoDate(t.dueDate)).length,
        overdueOpen: tasks.filter((t) => !t.completedAt && t.status !== 'CANCELLED' && t.dueDate && isoDate(t.dueDate) < cutoff).length,
        byStatus,
        updatesPosted: updates.length,
        updatesAccepted: updates.filter((u) => u.review === 'ACCEPTED').length,
        hoursLogged: Math.round(updates.reduce((a, u) => a + (u.hoursSpent ? Number(u.hoursSpent) : 0), 0) * 10) / 10,
      },
      projects: [...projects.values()].sort((a, b) => b.tasksCompleted - a.tasksCompleted),
      achievements: achievements.map((a) => ({ id: a.id, title: a.title, date: isoDate(a.date) })),
      generatedAt: new Date().toISOString(),
    };
  }
}
