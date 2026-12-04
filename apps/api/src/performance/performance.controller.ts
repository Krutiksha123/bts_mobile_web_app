import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermissions } from '../common/decorators';
import type { RequestUser } from '../common/request-user';
import { AcknowledgeDto, CreateReviewDto, MeasuredQuery, ReviewListQuery, SelfAssessmentDto, UpdateReviewDto } from './performance.dto';
import { PerformanceService } from './performance.service';

@ApiTags('performance')
@ApiBearerAuth()
@Controller('reviews')
export class PerformanceController {
  constructor(private readonly reviews: PerformanceService) {}

  @Get()
  list(@CurrentUser() u: RequestUser, @Query() q: ReviewListQuery) {
    return this.reviews.list(u, q);
  }

  /** Measured data for a person and period, before a review exists. */
  @Get('measured')
  measured(@CurrentUser() u: RequestUser, @Query() q: MeasuredQuery) {
    return this.reviews.preview(u, q.employeeId, q.from, q.to);
  }

  @RequirePermissions('performance.review')
  @Post()
  create(@CurrentUser() u: RequestUser, @Body() dto: CreateReviewDto) {
    return this.reviews.create(u, dto);
  }

  @Get(':id')
  get(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.reviews.get(u, id);
  }

  @RequirePermissions('performance.review')
  @Patch(':id')
  update(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateReviewDto) {
    return this.reviews.update(u, id, dto);
  }

  @RequirePermissions('performance.review')
  @Post(':id/share')
  share(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.reviews.share(u, id);
  }

  @RequirePermissions('performance.review')
  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.reviews.remove(u, id);
  }

  @Post(':id/self-assessment')
  self(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SelfAssessmentDto) {
    return this.reviews.selfAssess(u, id, dto.selfAssessment);
  }

  @Post(':id/acknowledge')
  acknowledge(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AcknowledgeDto) {
    return this.reviews.acknowledge(u, id, dto);
  }
}
