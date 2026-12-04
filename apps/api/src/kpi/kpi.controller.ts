import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermissions } from '../common/decorators';
import type { RequestUser } from '../common/request-user';
import { AssignKpiDto, KpiListQuery, KpiProgressDto, KpiTemplateInput, UpdateKpiDto, UpdateKpiTemplateDto } from './kpi.dto';
import { KpiService } from './kpi.service';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

@ApiTags('kpi')
@ApiBearerAuth()
@Controller()
export class KpiController {
  constructor(private readonly kpi: KpiService) {}

  @RequirePermissions('kpi.manage')
  @Get('kpi-templates')
  templates(@Query('all') all?: string) {
    return this.kpi.templates(all === 'true');
  }

  @RequirePermissions('kpi.manage')
  @Post('kpi-templates')
  createTemplate(@CurrentUser() u: RequestUser, @Body() dto: KpiTemplateInput) {
    return this.kpi.createTemplate(u, dto);
  }

  @RequirePermissions('kpi.manage')
  @Patch('kpi-templates/:id')
  updateTemplate(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateKpiTemplateDto) {
    return this.kpi.updateTemplate(u, id, dto);
  }

  @RequirePermissions('kpi.read')
  @Get('kpis/summary')
  summary(@CurrentUser() u: RequestUser, @Query('from') from: string, @Query('to') to: string) {
    if (!DATE.test(from ?? '') || !DATE.test(to ?? '') || to < from) throw new BadRequestException('Give a valid from and to date.');
    return this.kpi.summary(u, from, to);
  }

  @RequirePermissions('kpi.read')
  @Get('kpis')
  list(@CurrentUser() u: RequestUser, @Query() q: KpiListQuery) {
    return this.kpi.list(u, q);
  }

  @RequirePermissions('kpi.manage')
  @Post('kpis')
  assign(@CurrentUser() u: RequestUser, @Body() dto: AssignKpiDto) {
    return this.kpi.assign(u, dto);
  }

  @RequirePermissions('kpi.read')
  @Get('kpis/:id')
  get(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.kpi.get(u, id);
  }

  @RequirePermissions('kpi.manage')
  @Patch('kpis/:id')
  update(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateKpiDto) {
    return this.kpi.update(u, id, dto);
  }

  @RequirePermissions('kpi.manage')
  @Delete('kpis/:id')
  @HttpCode(204)
  remove(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.kpi.remove(u, id);
  }

  @RequirePermissions('kpi.read')
  @Post('kpis/:id/progress')
  record(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: KpiProgressDto) {
    return this.kpi.record(u, id, dto);
  }
}
