import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { hasPermission, type EmployeeDto, type Paginated, type Role } from '@bts/shared';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
import { AccessService } from '../access/access.service';
import { AuditService } from '../audit/audit.service';
import type { RequestUser } from '../common/request-user';
import { OnboardingService } from '../onboarding/onboarding.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateEmployeeDto, ListEmployeesQuery, UpdateEmployeeDto } from './employees.dto';

const include = {
  department: { select: { id: true, name: true } },
  designation: { select: { id: true, title: true } },
  reportingManager: { select: { id: true, firstName: true, lastName: true, employeeCode: true } },
  user: { select: { roles: { select: { role: true } } } },
} satisfies Prisma.EmployeeInclude;
type EmployeeRow = Prisma.EmployeeGetPayload<{ include: typeof include }>;

/** Roles an HR Admin may hand out. Only a System Admin may grant the others. */
const HR_ASSIGNABLE: Role[] = ['EMPLOYEE', 'TEAM_LEADER', 'HOD'];

export function toEmployeeDto(e: EmployeeRow): EmployeeDto {
  return {
    id: e.id,
    employeeCode: e.employeeCode,
    firstName: e.firstName,
    lastName: e.lastName,
    fullName: `${e.firstName} ${e.lastName}`,
    workEmail: e.workEmail,
    phone: e.phone,
    dateOfJoining: e.dateOfJoining.toISOString().slice(0, 10),
    status: e.status,
    workMode: e.workMode,
    department: e.department,
    designation: e.designation,
    reportingManager: e.reportingManager
      ? {
          id: e.reportingManager.id,
          fullName: `${e.reportingManager.firstName} ${e.reportingManager.lastName}`,
          employeeCode: e.reportingManager.employeeCode,
        }
      : null,
    roles: e.user?.roles.map((r) => r.role) ?? [],
    createdAt: e.createdAt.toISOString(),
    updatedAt: e.updatedAt.toISOString(),
  };
}

@Injectable()
export class EmployeesService {
  private readonly log = new Logger('Employees');

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly onboarding: OnboardingService,
  ) {}

  async list(user: RequestUser, q: ListEmployeesQuery): Promise<Paginated<EmployeeDto>> {
    const visible = await this.access.visibleEmployeeIds(user);
    const page = q.page ?? 1;
    const pageSize = q.pageSize ?? 25;
    const search = q.search?.trim();
    const where: Prisma.EmployeeWhereInput = {
      ...(visible ? { id: { in: visible } } : {}),
      ...(q.departmentId ? { departmentId: q.departmentId } : {}),
      ...(q.reportingManagerId ? { reportingManagerId: q.reportingManagerId } : {}),
      ...(q.status ? { status: q.status } : {}),
      ...(search
        ? {
            OR: [
              { firstName: { contains: search, mode: 'insensitive' } },
              { lastName: { contains: search, mode: 'insensitive' } },
              { workEmail: { contains: search, mode: 'insensitive' } },
              { employeeCode: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.employee.count({ where }),
      this.prisma.employee.findMany({
        where,
        include,
        orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    return { items: rows.map(toEmployeeDto), total, page, pageSize };
  }

  async get(user: RequestUser, id: string): Promise<EmployeeDto> {
    if (!(await this.access.canSeeEmployee(user, id))) throw new NotFoundException('Employee not found');
    const e = await this.prisma.employee.findUnique({ where: { id }, include });
    if (!e) throw new NotFoundException('Employee not found');
    return toEmployeeDto(e);
  }

  async me(user: RequestUser): Promise<EmployeeDto> {
    if (!user.employeeId) throw new NotFoundException('This account has no employee profile');
    return this.get(user, user.employeeId);
  }

  async create(actor: RequestUser, dto: CreateEmployeeDto): Promise<{ employee: EmployeeDto; temporaryPassword: string }> {
    const roles: Role[] = dto.roles?.length ? dto.roles : ['EMPLOYEE'];
    this.assertCanAssign(actor, roles);
    if (!roles.includes('EMPLOYEE')) roles.push('EMPLOYEE');

    const email = dto.workEmail.toLowerCase().trim();
    const employeeCode = dto.employeeCode ?? (await this.nextEmployeeCode());
    const temporaryPassword = this.temporaryPassword();

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email,
            passwordHash: await bcrypt.hash(temporaryPassword, 12),
            mustChangePassword: true,
            roles: { create: roles.map((role) => ({ role })) },
          },
        });
        return tx.employee.create({
          data: {
            employeeCode,
            userId: user.id,
            firstName: dto.firstName.trim(),
            lastName: dto.lastName.trim(),
            workEmail: email,
            phone: dto.phone ?? null,
            dateOfJoining: new Date(dto.dateOfJoining),
            workMode: dto.workMode ?? 'OFFICE',
            departmentId: dto.departmentId ?? null,
            designationId: dto.designationId ?? null,
            reportingManagerId: dto.reportingManagerId ?? null,
          },
          include,
        });
      });
      const employee = toEmployeeDto(created);
      await this.audit.log({ actorId: actor.userId, action: 'employee.create', entity: 'employee', entityId: employee.id, after: employee });
      // Every new joiner gets the company joining checklist (scope doc section 5, onboarding).
      await this.onboarding.start(employee.id, actor.employeeId, actor.userId).catch((e) => this.log.warn(`Onboarding not started: ${(e as Error).message}`));
      return { employee, temporaryPassword };
    } catch (e) {
      this.handleUnique(e);
    }
  }

  async update(actor: RequestUser, id: string, dto: UpdateEmployeeDto): Promise<EmployeeDto> {
    const existing = await this.prisma.employee.findUnique({ where: { id }, include });
    if (!existing) throw new NotFoundException('Employee not found');
    if (dto.reportingManagerId) await this.assertNoCycle(id, dto.reportingManagerId);
    if (dto.roles) {
      this.assertCanAssign(actor, dto.roles);
      // An HR Admin may not strip a role they are not allowed to grant.
      const current = existing.user?.roles.map((r) => r.role) ?? [];
      this.assertCanAssign(actor, current.filter((r) => !dto.roles!.includes(r)));
    }

    const email = dto.workEmail?.toLowerCase().trim();
    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        if (existing.userId && (dto.roles || email)) {
          const roles = dto.roles ? [...new Set<Role>([...dto.roles, 'EMPLOYEE'])] : undefined;
          await tx.user.update({
            where: { id: existing.userId },
            data: {
              ...(email ? { email } : {}),
              ...(roles ? { roles: { deleteMany: {}, create: roles.map((role) => ({ role })) } } : {}),
            },
          });
        }
        return tx.employee.update({
          where: { id },
          data: {
            employeeCode: dto.employeeCode,
            firstName: dto.firstName?.trim(),
            lastName: dto.lastName?.trim(),
            workEmail: email,
            phone: dto.phone,
            dateOfJoining: dto.dateOfJoining ? new Date(dto.dateOfJoining) : undefined,
            dateOfExit: dto.dateOfExit === undefined ? undefined : dto.dateOfExit ? new Date(dto.dateOfExit) : null,
            workMode: dto.workMode,
            departmentId: dto.departmentId,
            designationId: dto.designationId,
            reportingManagerId: dto.reportingManagerId,
          },
          include,
        });
      });
      const after = toEmployeeDto(updated);
      await this.audit.log({ actorId: actor.userId, action: 'employee.update', entity: 'employee', entityId: id, before: toEmployeeDto(existing), after });
      return after;
    } catch (e) {
      this.handleUnique(e);
    }
  }

  async setStatus(actor: RequestUser, id: string, status: 'ACTIVE' | 'INACTIVE', dateOfExit?: string): Promise<EmployeeDto> {
    const existing = await this.prisma.employee.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Employee not found');
    if (existing.id === actor.employeeId) throw new BadRequestException('You cannot change your own status');
    const updated = await this.prisma.$transaction(async (tx) => {
      if (existing.userId) {
        await tx.user.update({ where: { id: existing.userId }, data: { isActive: status === 'ACTIVE' } });
        if (status === 'INACTIVE') {
          await tx.refreshToken.updateMany({ where: { userId: existing.userId, revokedAt: null }, data: { revokedAt: new Date() } });
        }
      }
      return tx.employee.update({
        where: { id },
        data: {
          status,
          dateOfExit: status === 'INACTIVE' ? new Date(dateOfExit ?? new Date().toISOString().slice(0, 10)) : null,
        },
        include,
      });
    });
    await this.audit.log({ actorId: actor.userId, action: `employee.${status === 'ACTIVE' ? 'activate' : 'deactivate'}`, entity: 'employee', entityId: id, before: { status: existing.status }, after: { status } });
    return toEmployeeDto(updated);
  }

  async directReports(user: RequestUser, id: string): Promise<EmployeeDto[]> {
    if (!(await this.access.canSeeEmployee(user, id))) throw new NotFoundException('Employee not found');
    const rows = await this.prisma.employee.findMany({ where: { reportingManagerId: id }, include, orderBy: { firstName: 'asc' } });
    return rows.map(toEmployeeDto);
  }

  // ---- helpers ----
  private assertCanAssign(actor: RequestUser, roles: Role[]) {
    if (hasPermission(actor.roles, 'roles.assign')) return;
    const blocked = roles.filter((r) => !HR_ASSIGNABLE.includes(r));
    if (blocked.length) throw new ForbiddenException(`Only a System Admin can assign: ${blocked.join(', ')}`);
  }

  private async assertNoCycle(employeeId: string, managerId: string) {
    if (employeeId === managerId) throw new BadRequestException('An employee cannot report to themselves');
    const tree = await this.access.reportingTree(employeeId);
    if (tree.includes(managerId)) throw new BadRequestException('This manager already reports to the employee (circular reporting line)');
  }

  private async nextEmployeeCode(): Promise<string> {
    const rows = await this.prisma.$queryRaw<{ max: number | null }[]>`
      SELECT MAX(CAST(SUBSTRING(employee_code FROM 4) AS INTEGER)) AS max
      FROM employees WHERE employee_code ~ '^BI-[0-9]+$'`;
    const n = (rows[0]?.max ?? 0) + 1;
    return `BI-${String(n).padStart(4, '0')}`;
  }

  private temporaryPassword(): string {
    // Meets the password rule: upper, lower, digit, 8+ chars.
    return `Bi${randomBytes(6).toString('base64url')}${Math.floor(10 + Math.random() * 89)}`;
  }

  private handleUnique(e: unknown): never {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      throw new ConflictException('An employee or user with this email or employee code already exists');
    }
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2003') {
      throw new BadRequestException('Department, designation or manager does not exist');
    }
    throw e;
  }
}
