import { Body, Controller, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiTags } from '@nestjs/swagger';
import { ArrayUnique, IsArray, IsBoolean, IsIn } from 'class-validator';
import { ROLES, type Role } from '@bts/shared';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
import { AuditService } from '../audit/audit.service';
import { CurrentUser, RequirePermissions } from '../common/decorators';
import type { RequestUser } from '../common/request-user';
import { PrismaService } from '../prisma/prisma.service';

class SetRolesDto {
  @ApiProperty({ enum: ROLES, isArray: true })
  @IsArray()
  @ArrayUnique()
  @IsIn(ROLES, { each: true })
  roles: Role[];
}

class SetActiveDto {
  @ApiProperty() @IsBoolean() isActive: boolean;
}

/** System Admin: user accounts, roles and password resets (scope doc section 3). */
@ApiTags('users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  @RequirePermissions('users.manage')
  @Get()
  async list() {
    const users = await this.prisma.user.findMany({
      orderBy: { email: 'asc' },
      include: { roles: true, employee: { select: { id: true, employeeCode: true, firstName: true, lastName: true } } },
    });
    return users.map((u) => ({
      id: u.id,
      email: u.email,
      isActive: u.isActive,
      lastLoginAt: u.lastLoginAt,
      locked: !!u.lockedUntil && u.lockedUntil > new Date(),
      roles: u.roles.map((r) => r.role),
      employee: u.employee,
    }));
  }

  @RequirePermissions('roles.assign')
  @Patch(':id/roles')
  async setRoles(@CurrentUser() actor: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SetRolesDto) {
    const user = await this.prisma.user.findUnique({ where: { id }, include: { roles: true } });
    if (!user) throw new NotFoundException('User not found');
    const roles = [...new Set<Role>(dto.roles.length ? dto.roles : ['EMPLOYEE'])];
    await this.prisma.user.update({
      where: { id },
      data: { roles: { deleteMany: {}, create: roles.map((role) => ({ role })) } },
    });
    await this.audit.log({ actorId: actor.userId, action: 'user.roles', entity: 'user', entityId: id, before: user.roles.map((r) => r.role), after: roles });
    return { id, roles };
  }

  @RequirePermissions('users.manage')
  @Patch(':id/active')
  async setActive(@CurrentUser() actor: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SetActiveDto) {
    await this.prisma.user.update({ where: { id }, data: { isActive: dto.isActive } });
    if (!dto.isActive) {
      await this.prisma.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    }
    await this.audit.log({ actorId: actor.userId, action: 'user.active', entity: 'user', entityId: id, after: dto });
    return { id, isActive: dto.isActive };
  }

  /** Issues a one-time temporary password. The user must change it at next login. */
  @RequirePermissions('users.manage', 'employees.update')
  @Post(':id/reset-password')
  @HttpCode(200)
  async resetPassword(@CurrentUser() actor: RequestUser, @Param('id', ParseUUIDPipe) id: string) {
    const temporaryPassword = `Bi${randomBytes(6).toString('base64url')}${Math.floor(10 + Math.random() * 89)}`;
    await this.prisma.user.update({
      where: { id },
      data: { passwordHash: await bcrypt.hash(temporaryPassword, 12), mustChangePassword: true, failedLogins: 0, lockedUntil: null },
    });
    await this.prisma.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    await this.audit.log({ actorId: actor.userId, action: 'user.reset_password', entity: 'user', entityId: id });
    return { temporaryPassword };
  }
}
