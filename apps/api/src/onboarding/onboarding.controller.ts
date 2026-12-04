import {
  Body, Controller, Delete, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, StreamableFile, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermissions } from '../common/decorators';
import type { RequestUser } from '../common/request-user';
import { StorageService } from '../storage/storage.service';
import { ChecklistItemInput, ItemStatusDto, OnboardingListQuery, StartOnboardingDto, TemplateItemInput, UpdateTemplateItemDto } from './onboarding.dto';
import { OnboardingService } from './onboarding.service';

@ApiTags('onboarding')
@ApiBearerAuth()
@Controller('onboarding')
export class OnboardingController {
  constructor(private readonly onboarding: OnboardingService) {}

  @RequirePermissions('onboarding.manage')
  @Get('template')
  template() {
    return this.onboarding.template();
  }

  @RequirePermissions('onboarding.manage')
  @Post('template')
  addTemplateItem(@CurrentUser() u: RequestUser, @Body() dto: TemplateItemInput) {
    return this.onboarding.addTemplateItem(u, dto);
  }

  @RequirePermissions('onboarding.manage')
  @Patch('template/:id')
  updateTemplateItem(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTemplateItemDto) {
    return this.onboarding.updateTemplateItem(u, id, dto);
  }

  @Get()
  list(@CurrentUser() u: RequestUser, @Query() q: OnboardingListQuery) {
    return this.onboarding.list(u, q.status);
  }

  @RequirePermissions('onboarding.manage')
  @Post()
  start(@CurrentUser() u: RequestUser, @Body() dto: StartOnboardingDto) {
    return this.onboarding.startByHr(u, dto.employeeId);
  }

  @Get('me')
  mine(@CurrentUser() u: RequestUser) {
    if (!u.employeeId) throw new NotFoundException('No onboarding checklist');
    return this.onboarding.forEmployee(u, u.employeeId);
  }

  @Get('employees/:employeeId')
  forEmployee(@CurrentUser() u: RequestUser, @Param('employeeId', ParseUUIDPipe) id: string) {
    return this.onboarding.forEmployee(u, id);
  }

  @RequirePermissions('onboarding.manage')
  @Post('checklists/:id/items')
  addItem(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ChecklistItemInput) {
    return this.onboarding.addItem(u, id, dto);
  }

  @Patch('items/:id')
  setStatus(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ItemStatusDto) {
    return this.onboarding.setStatus(u, id, dto);
  }

  @RequirePermissions('onboarding.manage')
  @Delete('items/:id')
  removeItem(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.onboarding.removeItem(u, id);
  }

  @Post('items/:id/file')
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: StorageService.MAX_BYTES } }))
  upload(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string, @UploadedFile() file?: Express.Multer.File) {
    return this.onboarding.upload(u, id, file);
  }

  @Get('items/:id/file')
  async download(@CurrentUser() u: RequestUser, @Param('id', ParseUUIDPipe) id: string) {
    const f = await this.onboarding.download(u, id);
    return new StreamableFile(f.stream, { type: f.mimeType, disposition: `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}` });
  }
}
