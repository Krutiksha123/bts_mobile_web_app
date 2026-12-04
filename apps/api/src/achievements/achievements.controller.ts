import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermissions } from '../common/decorators';
import type { RequestUser } from '../common/request-user';
import { AchievementDecisionDto, AchievementListQuery, CreateAchievementDto, UpdateAchievementDto } from './achievements.dto';
import { AchievementsService } from './achievements.service';

@ApiTags('achievements')
@ApiBearerAuth()
@Controller('achievements')
export class AchievementsController {
  constructor(private readonly achievements: AchievementsService) {}

  @Get()
  list(@CurrentUser() u: RequestUser, @Query() q: AchievementListQuery) {
    return this.achievements.list(u, q);
  }

  @RequirePermissions('achievements.create', 'achievements.review')
  @Post()
  create(@CurrentUser() u: RequestUser, @Body() dto: CreateAchievementDto) {
    return this.achievements.create(u, dto);
  }

  @RequirePermissions('achievements.create', 'achievements.review')
  @Patch(':id')
  update(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAchievementDto) {
    return this.achievements.update(u, id, dto);
  }

  @RequirePermissions('achievements.review')
  @Post(':id/decision')
  decide(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AchievementDecisionDto) {
    return this.achievements.decide(u, id, dto);
  }

  @RequirePermissions('achievements.create', 'achievements.review')
  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.achievements.remove(u, id);
  }
}
