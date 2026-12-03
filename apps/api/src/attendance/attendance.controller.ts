import { Body, Controller, Get, Headers, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermissions } from '../common/decorators';
import type { RequestUser } from '../common/request-user';
import { CheckInDto, CorrectionListQuery, CreateCorrectionDto, DecisionDto, MonthQuery, RegisterQuery } from './attendance.dto';
import { AttendanceService } from './attendance.service';

@ApiTags('attendance')
@ApiBearerAuth()
@Controller('attendance')
export class AttendanceController {
  constructor(private readonly attendance: AttendanceService) {}

  @RequirePermissions('attendance.mark')
  @Get('today')
  today(@CurrentUser() u: RequestUser) {
    return this.attendance.todayFor(u);
  }

  /** The mobile app sends X-Client: mobile so records show where they came from. */
  @RequirePermissions('attendance.mark')
  @Post('check-in')
  @HttpCode(200)
  checkIn(@CurrentUser() u: RequestUser, @Body() dto: CheckInDto, @Headers('x-client') client?: string) {
    return this.attendance.checkIn(u, dto, client === 'mobile' ? 'APP' : 'WEB');
  }

  @RequirePermissions('attendance.mark')
  @Post('check-out')
  @HttpCode(200)
  checkOut(@CurrentUser() u: RequestUser) {
    return this.attendance.checkOut(u);
  }

  @RequirePermissions('attendance.mark')
  @Get('me')
  mine(@CurrentUser() u: RequestUser, @Query() q: MonthQuery) {
    return this.attendance.month(u, u.employeeId ?? '00000000-0000-0000-0000-000000000000', q.month);
  }

  @RequirePermissions('attendance.review', 'attendance.manage')
  @Get('register')
  register(@CurrentUser() u: RequestUser, @Query() q: RegisterQuery) {
    return this.attendance.register(u, q.date, q.departmentId);
  }

  @RequirePermissions('attendance.review', 'attendance.manage')
  @Get('employees/:id')
  employeeMonth(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Query() q: MonthQuery) {
    return this.attendance.month(u, id, q.month);
  }

  // ---- corrections ----
  @RequirePermissions('attendance.mark')
  @Post('corrections')
  createCorrection(@CurrentUser() u: RequestUser, @Body() dto: CreateCorrectionDto) {
    return this.attendance.createCorrection(u, dto);
  }

  @RequirePermissions('attendance.mark')
  @Get('corrections')
  listCorrections(@CurrentUser() u: RequestUser, @Query() q: CorrectionListQuery) {
    return this.attendance.listCorrections(u, q);
  }

  @RequirePermissions('attendance.review', 'attendance.manage')
  @Patch('corrections/:id/decision')
  decide(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DecisionDto) {
    return this.attendance.decideCorrection(u, id, dto);
  }

  @RequirePermissions('attendance.mark')
  @Post('corrections/:id/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.attendance.cancelCorrection(u, id);
  }
}
