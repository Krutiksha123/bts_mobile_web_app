import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermissions } from '../common/decorators';
import type { RequestUser } from '../common/request-user';
import { CreateEmployeeDto, ListEmployeesQuery, SetStatusDto, UpdateEmployeeDto } from './employees.dto';
import { EmployeesService } from './employees.service';

@ApiTags('employees')
@ApiBearerAuth()
@Controller('employees')
export class EmployeesController {
  constructor(private readonly employees: EmployeesService) {}

  @RequirePermissions('employees.read')
  @Get()
  list(@CurrentUser() u: RequestUser, @Query() q: ListEmployeesQuery) {
    return this.employees.list(u, q);
  }

  @Get('me')
  me(@CurrentUser() u: RequestUser) {
    return this.employees.me(u);
  }

  @RequirePermissions('employees.read')
  @Get(':id')
  get(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.employees.get(u, id);
  }

  @RequirePermissions('employees.read')
  @Get(':id/direct-reports')
  directReports(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.employees.directReports(u, id);
  }

  @RequirePermissions('employees.create')
  @Post()
  create(@CurrentUser() u: RequestUser, @Body() dto: CreateEmployeeDto) {
    return this.employees.create(u, dto);
  }

  @RequirePermissions('employees.update')
  @Patch(':id')
  update(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateEmployeeDto) {
    return this.employees.update(u, id, dto);
  }

  @RequirePermissions('employees.deactivate')
  @Patch(':id/status')
  setStatus(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SetStatusDto) {
    return this.employees.setStatus(u, id, dto.status, dto.dateOfExit);
  }
}
