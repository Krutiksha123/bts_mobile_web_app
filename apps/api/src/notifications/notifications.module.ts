import { Body, Controller, Delete, Get, Global, HttpCode, Injectable, Module, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, Length } from 'class-validator';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { NotificationDto } from '@bts/shared';
import { CurrentUser } from '../common/decorators';
import type { RequestUser } from '../common/request-user';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from './mail.service';
import { PushService } from './push.service';

export interface NewNotification {
  type: string;
  title: string;
  body?: string;
  link?: string;
}

/** In-app notifications, also pushed to the user's Android devices when FCM is configured. */
@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService, private readonly push: PushService) {}

  async toUsers(userIds: (string | null | undefined)[], n: NewNotification) {
    const ids = [...new Set(userIds.filter((x): x is string => !!x))];
    if (!ids.length) return;
    await this.prisma.notification.createMany({ data: ids.map((userId) => ({ userId, ...n })) });
    void this.push.toUsers(ids, n.title, n.body, n.link);
  }

  /** Notify the login accounts of the given employees. */
  async toEmployees(employeeIds: (string | null | undefined)[], n: NewNotification) {
    const ids = employeeIds.filter((x): x is string => !!x);
    if (!ids.length) return;
    const emps = await this.prisma.employee.findMany({ where: { id: { in: ids } }, select: { userId: true } });
    await this.toUsers(emps.map((e) => e.userId), n);
  }

  /** Every active user holding the permission-bearing role (e.g. HR_ADMIN). */
  async toRole(role: 'HR_ADMIN' | 'DIRECTOR' | 'SYSTEM_ADMIN', n: NewNotification) {
    const users = await this.prisma.user.findMany({ where: { isActive: true, roles: { some: { role } } }, select: { id: true } });
    await this.toUsers(users.map((u) => u.id), n);
  }
}

class DeviceTokenDto {
  @ApiProperty() @IsString() @Length(10, 4096) token: string;
  @ApiPropertyOptional({ enum: ['android', 'ios'] }) @IsOptional() @IsIn(['android', 'ios']) platform?: string;
}

@ApiTags('notifications')
@ApiBearerAuth()
@Controller('notifications')
class NotificationsController {
  constructor(private readonly prisma: PrismaService, private readonly push: PushService) {}

  /** The Android app registers its FCM token after sign-in. */
  @Post('devices')
  @HttpCode(204)
  async addDevice(@CurrentUser() u: RequestUser, @Body() dto: DeviceTokenDto) {
    await this.push.register(u.userId, dto.token, dto.platform);
  }

  @Delete('devices/:token')
  @HttpCode(204)
  async removeDevice(@CurrentUser() u: RequestUser, @Param('token') token: string) {
    await this.push.unregister(u.userId, token);
  }

  @Get()
  async list(@CurrentUser() u: RequestUser, @Query('unread') unread?: string) {
    const [items, unreadCount] = await this.prisma.$transaction([
      this.prisma.notification.findMany({
        where: { userId: u.userId, ...(unread === 'true' ? { readAt: null } : {}) },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      this.prisma.notification.count({ where: { userId: u.userId, readAt: null } }),
    ]);
    const dto: NotificationDto[] = items.map((n) => ({
      id: n.id, type: n.type, title: n.title, body: n.body, link: n.link,
      readAt: n.readAt?.toISOString() ?? null, createdAt: n.createdAt.toISOString(),
    }));
    return { items: dto, unreadCount };
  }

  @Post(':id/read')
  @HttpCode(204)
  async read(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.prisma.notification.updateMany({ where: { id, userId: u.userId, readAt: null }, data: { readAt: new Date() } });
  }

  @Post('read-all')
  @HttpCode(204)
  async readAll(@CurrentUser() u: RequestUser) {
    await this.prisma.notification.updateMany({ where: { userId: u.userId, readAt: null }, data: { readAt: new Date() } });
  }
}

@Global()
@Module({ controllers: [NotificationsController], providers: [NotificationsService, PushService, MailService], exports: [NotificationsService, PushService, MailService] })
export class NotificationsModule {}
