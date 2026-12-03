import { Controller, Get, Global, Module, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../common/decorators';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from './audit.service';

@ApiTags('audit')
@ApiBearerAuth()
@Controller('audit-logs')
class AuditController {
  constructor(private readonly prisma: PrismaService) {}

  @RequirePermissions('audit.read')
  @Get()
  list(@Query('entity') entity?: string, @Query('entityId') entityId?: string) {
    return this.prisma.auditLog.findMany({
      where: { entity: entity || undefined, entityId: entityId || undefined },
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: { actor: { select: { email: true } } },
    });
  }
}

@Global()
@Module({ providers: [AuditService], controllers: [AuditController], exports: [AuditService] })
export class AuditModule {}
