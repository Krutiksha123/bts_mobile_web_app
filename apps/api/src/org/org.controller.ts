import { Body, ConflictException, Controller, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { CurrentUser, RequirePermissions } from '../common/decorators';
import type { RequestUser } from '../common/request-user';
import { PrismaService } from '../prisma/prisma.service';
import { CreateDepartmentDto, CreateDesignationDto, UpdateDepartmentDto, UpdateDesignationDto } from './org.dto';

function uniqueGuard(e: unknown): never {
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
    throw new ConflictException('A record with this name or code already exists');
  }
  throw e;
}

@ApiTags('organisation')
@ApiBearerAuth()
@Controller()
export class OrgController {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  // ---- Departments ----
  @RequirePermissions('org.read')
  @Get('departments')
  async departments() {
    const rows = await this.prisma.department.findMany({
      orderBy: { name: 'asc' },
      include: {
        head: { select: { id: true, firstName: true, lastName: true } },
        _count: { select: { employees: { where: { status: 'ACTIVE' } } } },
      },
    });
    return rows.map((d) => ({
      id: d.id,
      name: d.name,
      code: d.code,
      isActive: d.isActive,
      headId: d.headId,
      headName: d.head ? `${d.head.firstName} ${d.head.lastName}` : null,
      employeeCount: d._count.employees,
    }));
  }

  @RequirePermissions('org.manage')
  @Post('departments')
  async createDepartment(@CurrentUser() u: RequestUser, @Body() dto: CreateDepartmentDto) {
    const d = await this.prisma.department.create({ data: dto }).catch(uniqueGuard);
    await this.audit.log({ actorId: u.userId, action: 'department.create', entity: 'department', entityId: d.id, after: d });
    return d;
  }

  @RequirePermissions('org.manage')
  @Patch('departments/:id')
  async updateDepartment(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateDepartmentDto) {
    const before = await this.prisma.department.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('Department not found');
    const d = await this.prisma.department.update({ where: { id }, data: dto }).catch(uniqueGuard);
    await this.audit.log({ actorId: u.userId, action: 'department.update', entity: 'department', entityId: id, before, after: d });
    return d;
  }

  // ---- Designations ----
  @RequirePermissions('org.read')
  @Get('designations')
  designations() {
    return this.prisma.designation.findMany({ orderBy: [{ level: 'asc' }, { title: 'asc' }] });
  }

  @RequirePermissions('org.manage')
  @Post('designations')
  async createDesignation(@CurrentUser() u: RequestUser, @Body() dto: CreateDesignationDto) {
    const d = await this.prisma.designation.create({ data: dto }).catch(uniqueGuard);
    await this.audit.log({ actorId: u.userId, action: 'designation.create', entity: 'designation', entityId: d.id, after: d });
    return d;
  }

  @RequirePermissions('org.manage')
  @Patch('designations/:id')
  async updateDesignation(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateDesignationDto) {
    const before = await this.prisma.designation.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('Designation not found');
    const d = await this.prisma.designation.update({ where: { id }, data: dto }).catch(uniqueGuard);
    await this.audit.log({ actorId: u.userId, action: 'designation.update', entity: 'designation', entityId: id, before, after: d });
    return d;
  }
}
