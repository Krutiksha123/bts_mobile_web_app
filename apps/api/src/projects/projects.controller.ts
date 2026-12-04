import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermissions } from '../common/decorators';
import type { RequestUser } from '../common/request-user';
import { CreateMilestoneDto, CreateProjectDto, ProjectListQuery, SetMembersDto, UpdateMilestoneDto, UpdateProjectDto } from './projects.dto';
import { ProjectsService } from './projects.service';

@ApiTags('projects')
@ApiBearerAuth()
@Controller()
export class ProjectsController {
  constructor(private readonly projects: ProjectsService) {}

  @RequirePermissions('projects.read')
  @Get('projects')
  list(@CurrentUser() u: RequestUser, @Query() q: ProjectListQuery) {
    return this.projects.list(u, q);
  }

  @RequirePermissions('projects.read')
  @Get('projects/:id')
  get(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.projects.get(u, id);
  }

  @RequirePermissions('projects.manage')
  @Post('projects')
  create(@CurrentUser() u: RequestUser, @Body() dto: CreateProjectDto) {
    return this.projects.create(u, dto);
  }

  @RequirePermissions('projects.read')
  @Patch('projects/:id')
  update(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateProjectDto) {
    return this.projects.update(u, id, dto);
  }

  @RequirePermissions('projects.read')
  @Put('projects/:id/members')
  members(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SetMembersDto) {
    return this.projects.setMembers(u, id, dto);
  }

  @RequirePermissions('projects.read')
  @Post('projects/:id/milestones')
  addMilestone(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateMilestoneDto) {
    return this.projects.addMilestone(u, id, dto);
  }

  @RequirePermissions('projects.read')
  @Patch('milestones/:id')
  updateMilestone(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateMilestoneDto) {
    return this.projects.updateMilestone(u, id, dto);
  }

  @RequirePermissions('projects.read')
  @Delete('milestones/:id')
  removeMilestone(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.projects.removeMilestone(u, id);
  }
}
