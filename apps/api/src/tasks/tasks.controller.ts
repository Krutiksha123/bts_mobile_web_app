import {
  Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, StreamableFile, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermissions } from '../common/decorators';
import type { RequestUser } from '../common/request-user';
import { StorageService } from '../storage/storage.service';
import {
  CommentDto, CreateTaskDto, DailyUpdateInput, LinkAttachmentDto, ReviewDto, SummaryQuery, TaskListQuery, TaskStatusDto, UpdateListQuery, UpdateTaskDto,
} from './tasks.dto';
import { TasksService } from './tasks.service';

@ApiTags('tasks')
@ApiBearerAuth()
@Controller()
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @RequirePermissions('tasks.read')
  @Get('tasks/summary')
  summary(@CurrentUser() u: RequestUser, @Query() q: SummaryQuery) {
    return this.tasks.summary(u, q);
  }

  @RequirePermissions('tasks.read')
  @Get('tasks')
  list(@CurrentUser() u: RequestUser, @Query() q: TaskListQuery) {
    return this.tasks.list(u, q);
  }

  @RequirePermissions('tasks.update', 'tasks.assign')
  @Post('tasks')
  create(@CurrentUser() u: RequestUser, @Body() dto: CreateTaskDto) {
    return this.tasks.create(u, dto);
  }

  @RequirePermissions('tasks.read')
  @Get('tasks/:id')
  get(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.tasks.get(u, id);
  }

  @RequirePermissions('tasks.update', 'tasks.assign')
  @Patch('tasks/:id')
  update(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTaskDto) {
    return this.tasks.update(u, id, dto);
  }

  @RequirePermissions('tasks.update', 'tasks.assign')
  @Patch('tasks/:id/status')
  status(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: TaskStatusDto) {
    return this.tasks.setStatus(u, id, dto);
  }

  @RequirePermissions('tasks.read')
  @Post('tasks/:id/comments')
  comment(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CommentDto) {
    return this.tasks.comment(u, id, dto.body);
  }

  @RequirePermissions('tasks.read')
  @Post('tasks/:id/attachments')
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: StorageService.MAX_BYTES } }))
  attach(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string, @UploadedFile() file?: Express.Multer.File) {
    return this.tasks.attachFile(u, id, file);
  }

  @RequirePermissions('tasks.read')
  @Post('tasks/:id/links')
  link(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: LinkAttachmentDto) {
    return this.tasks.attachLink(u, id, dto);
  }

  @RequirePermissions('tasks.read')
  @Get('attachments/:id/download')
  async download(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string) {
    const f = await this.tasks.download(u, id);
    return new StreamableFile(f.stream, {
      type: f.mimeType,
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`,
      length: f.size ?? undefined,
    });
  }

  @RequirePermissions('tasks.read')
  @Delete('attachments/:id')
  removeAttachment(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.tasks.removeAttachment(u, id);
  }

  @RequirePermissions('tasks.update')
  @Post('tasks/:id/updates')
  postUpdate(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DailyUpdateInput) {
    return this.tasks.postUpdate(u, id, dto);
  }

  @RequirePermissions('tasks.read')
  @Get('daily-updates')
  updates(@CurrentUser() u: RequestUser, @Query() q: UpdateListQuery) {
    return this.tasks.listUpdates(u, q);
  }

  @RequirePermissions('tasks.update', 'tasks.assign')
  @Patch('daily-updates/:id/review')
  review(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReviewDto) {
    return this.tasks.review(u, id, dto);
  }
}
