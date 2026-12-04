import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermissions } from '../common/decorators';
import type { RequestUser } from '../common/request-user';
import { FileFormatQuery, MisExportQuery, MisQueryDto, ReportScheduleInput, UpdateReportScheduleInput } from './mis.dto';
import { MisService } from './mis.service';
import { ReportsService } from './reports.service';

const asFile = (f: { name: string; type: string; data: Buffer }) =>
  new StreamableFile(f.data, { type: f.type, disposition: `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}` });

@ApiTags('mis')
@ApiBearerAuth()
@Controller()
export class MisController {
  constructor(private readonly mis: MisService, private readonly reports: ReportsService) {}

  @RequirePermissions('reports.view')
  @Get('mis')
  dashboard(@CurrentUser() u: RequestUser, @Query() q: MisQueryDto) {
    return this.mis.build(u, q);
  }

  @RequirePermissions('reports.export')
  @Get('mis/export')
  async export(@CurrentUser() u: RequestUser, @Query() q: MisExportQuery) {
    const report = await this.mis.build(u, q);
    return asFile(await this.reports.file(report, 'MIS report', q.format ?? 'xlsx'));
  }

  @RequirePermissions('reports.schedule')
  @Get('reports/schedules')
  schedules() {
    return this.reports.listSchedules();
  }

  @RequirePermissions('reports.schedule')
  @Get('reports/recipients')
  recipients() {
    return this.reports.recipients();
  }

  @RequirePermissions('reports.schedule')
  @Post('reports/schedules')
  create(@CurrentUser() u: RequestUser, @Body() dto: ReportScheduleInput) {
    return this.reports.createSchedule(u, dto);
  }

  @RequirePermissions('reports.schedule')
  @Patch('reports/schedules/:id')
  update(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateReportScheduleInput) {
    return this.reports.updateSchedule(u, id, dto);
  }

  @RequirePermissions('reports.schedule')
  @Delete('reports/schedules/:id')
  @HttpCode(204)
  remove(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.reports.removeSchedule(u, id);
  }

  @RequirePermissions('reports.schedule')
  @Post('reports/schedules/:id/run')
  runNow(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.reports.runNow(u, id);
  }

  @RequirePermissions('reports.view')
  @Get('reports/runs')
  runs(@CurrentUser() u: RequestUser) {
    return this.reports.runs(u);
  }

  @RequirePermissions('reports.view')
  @Get('reports/runs/:id')
  run(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.reports.run(u, id);
  }

  @RequirePermissions('reports.export')
  @Get('reports/runs/:id/file')
  async runFile(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Query() q: FileFormatQuery) {
    return asFile(await this.reports.runFile(u, id, q.format ?? 'xlsx'));
  }
}
