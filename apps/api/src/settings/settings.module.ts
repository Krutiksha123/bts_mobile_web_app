import { BadRequestException, Body, Controller, Get, Global, Module, Param, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { CurrentUser, RequirePermissions } from '../common/decorators';
import type { RequestUser } from '../common/request-user';
import { PrismaService } from '../prisma/prisma.service';
import { POLICY_DEFAULTS, type PolicyKey } from './policy-defaults';
import { SettingsService } from './settings.service';

@ApiTags('settings')
@ApiBearerAuth()
@Controller('settings')
class SettingsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
  ) {}

  /** All settings, with stored values overriding the defaults. */
  @Get()
  async all() {
    const stored = await this.prisma.appSetting.findMany();
    const result: Record<string, { value: unknown; isDefault: boolean }> = {};
    for (const [k, v] of Object.entries(POLICY_DEFAULTS)) result[k] = { value: v, isDefault: true };
    for (const s of stored) result[s.key] = { value: s.value, isDefault: false };
    return result;
  }

  @RequirePermissions('settings.manage')
  @Put(':key')
  async set(@CurrentUser() u: RequestUser, @Param('key') key: string, @Body() body: { value: unknown }) {
    if (!(key in POLICY_DEFAULTS)) throw new BadRequestException(`Unknown setting: ${key}`);
    if (body?.value === undefined) throw new BadRequestException('Body must be { "value": ... }');
    const before = await this.prisma.appSetting.findUnique({ where: { key } });
    const value = body.value as Prisma.InputJsonValue;
    const saved = await this.prisma.appSetting.upsert({
      where: { key },
      create: { key, value, updatedBy: u.userId },
      update: { value, updatedBy: u.userId },
    });
    this.settings.invalidate(key);
    await this.audit.log({ actorId: u.userId, action: 'setting.update', entity: 'setting', entityId: key as PolicyKey, before: before?.value ?? POLICY_DEFAULTS[key as PolicyKey], after: value });
    return saved;
  }
}

@Global()
@Module({ controllers: [SettingsController], providers: [SettingsService], exports: [SettingsService] })
export class SettingsModule {}
