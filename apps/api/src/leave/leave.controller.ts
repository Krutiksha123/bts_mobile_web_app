import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { DecisionDto } from '../attendance/attendance.dto';
import { hasPermission } from '@bts/shared';
import { CurrentUser, RequirePermissions } from '../common/decorators';
import type { RequestUser } from '../common/request-user';
import { AdjustBalanceDto, ApplyLeaveDto, CalendarQuery, CreateHolidayDto, CreateLeaveTypeDto, LeaveListQuery, UpdateLeaveTypeDto, YearQuery } from './leave.dto';
import { LeaveService } from './leave.service';

@ApiTags('leave')
@ApiBearerAuth()
@Controller()
export class LeaveController {
  constructor(private readonly leave: LeaveService) {}

  // ---- types ----
  @Get('leave/types')
  types(@CurrentUser() u: RequestUser, @Query('all') all?: string) {
    return this.leave.types(all === 'true' && hasPermission(u.roles, 'leave.manage'));
  }

  @RequirePermissions('leave.manage')
  @Post('leave/types')
  createType(@CurrentUser() u: RequestUser, @Body() dto: CreateLeaveTypeDto) {
    return this.leave.createType(u, dto);
  }

  @RequirePermissions('leave.manage')
  @Patch('leave/types/:id')
  updateType(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateLeaveTypeDto) {
    return this.leave.updateType(u, id, dto);
  }

  // ---- balances ----
  @RequirePermissions('leave.apply')
  @Get('leave/balances/me')
  myBalances(@CurrentUser() u: RequestUser, @Query() q: YearQuery) {
    return this.leave.balances(u, u.employeeId ?? '00000000-0000-0000-0000-000000000000', q.year);
  }

  @RequirePermissions('leave.approve', 'leave.manage')
  @Get('leave/balances/:employeeId')
  balances(@CurrentUser() u: RequestUser, @Param('employeeId', ParseUUIDPipe) id: string, @Query() q: YearQuery) {
    return this.leave.balances(u, id, q.year);
  }

  @RequirePermissions('leave.manage')
  @Put('leave/balances/:employeeId/:leaveTypeId')
  adjust(
    @CurrentUser() u: RequestUser,
    @Param('employeeId', ParseUUIDPipe) employeeId: string,
    @Param('leaveTypeId', ParseUUIDPipe) leaveTypeId: string,
    @Body() dto: AdjustBalanceDto,
  ) {
    return this.leave.adjustBalance(u, employeeId, leaveTypeId, dto);
  }

  // ---- requests ----
  @RequirePermissions('leave.apply')
  @Post('leave/requests')
  apply(@CurrentUser() u: RequestUser, @Body() dto: ApplyLeaveDto) {
    return this.leave.apply(u, dto);
  }

  @RequirePermissions('leave.apply')
  @Get('leave/requests')
  list(@CurrentUser() u: RequestUser, @Query() q: LeaveListQuery) {
    return this.leave.list(u, q);
  }

  @RequirePermissions('leave.approve', 'leave.manage')
  @Patch('leave/requests/:id/decision')
  decide(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DecisionDto) {
    return this.leave.decide(u, id, dto.decision, dto.note);
  }

  @RequirePermissions('leave.apply')
  @Post('leave/requests/:id/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.leave.cancel(u, id);
  }

  @RequirePermissions('leave.apply')
  @Get('leave/calendar')
  calendar(@CurrentUser() u: RequestUser, @Query() q: CalendarQuery) {
    return this.leave.calendarFor(u, q.month, q.departmentId);
  }

  // ---- holidays ----
  @Get('holidays')
  holidays(@Query() q: YearQuery) {
    return this.leave.holidays(q.year);
  }

  @RequirePermissions('leave.manage')
  @Post('holidays')
  addHoliday(@CurrentUser() u: RequestUser, @Body() dto: CreateHolidayDto) {
    return this.leave.addHoliday(u, dto);
  }

  @RequirePermissions('leave.manage')
  @Delete('holidays/:id')
  @HttpCode(204)
  async removeHoliday(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.leave.removeHoliday(u, id);
  }
}
