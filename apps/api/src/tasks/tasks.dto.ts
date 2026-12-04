import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsNumber, IsOptional, IsString, IsUrl, IsUUID, Length, Matches, Max, Min, ValidateIf } from 'class-validator';
import { OWNER_TASK_STATUSES, TASK_PRIORITIES, TASK_STATUSES, type TaskPriority, type TaskStatus } from '@bts/shared';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const URL_OPTS = { require_protocol: true, protocols: ['http', 'https'] };

export class CreateTaskDto {
  @ApiProperty() @IsString() @Length(2, 200) title: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(0, 4000) description?: string | null;
  @ApiPropertyOptional() @IsOptional() @ValidateIf((o) => o.projectId !== null) @IsUUID() projectId?: string | null;
  @ApiPropertyOptional() @IsOptional() @ValidateIf((o) => o.milestoneId !== null) @IsUUID() milestoneId?: string | null;
  @ApiPropertyOptional({ description: 'Defaults to yourself' }) @IsOptional() @IsUUID() ownerId?: string;
  @ApiPropertyOptional({ enum: TASK_PRIORITIES }) @IsOptional() @IsIn(TASK_PRIORITIES) priority?: TaskPriority;
  @ApiPropertyOptional() @IsOptional() @ValidateIf((o) => o.startDate !== null) @Matches(DATE) startDate?: string | null;
  @ApiPropertyOptional() @IsOptional() @ValidateIf((o) => o.dueDate !== null) @Matches(DATE) dueDate?: string | null;
}

export class UpdateTaskDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(2, 200) title?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(0, 4000) description?: string | null;
  @ApiPropertyOptional() @IsOptional() @ValidateIf((o) => o.projectId !== null) @IsUUID() projectId?: string | null;
  @ApiPropertyOptional() @IsOptional() @ValidateIf((o) => o.milestoneId !== null) @IsUUID() milestoneId?: string | null;
  @ApiPropertyOptional({ description: 'Reassign' }) @IsOptional() @IsUUID() ownerId?: string;
  @ApiPropertyOptional({ enum: TASK_PRIORITIES }) @IsOptional() @IsIn(TASK_PRIORITIES) priority?: TaskPriority;
  @ApiPropertyOptional() @IsOptional() @ValidateIf((o) => o.startDate !== null) @Matches(DATE) startDate?: string | null;
  @ApiPropertyOptional() @IsOptional() @ValidateIf((o) => o.dueDate !== null) @Matches(DATE) dueDate?: string | null;
}

export class TaskStatusDto {
  @ApiProperty({ enum: TASK_STATUSES }) @IsIn(TASK_STATUSES) status: TaskStatus;
  @ApiPropertyOptional({ description: 'Optional note, saved as a comment' }) @IsOptional() @IsString() @Length(0, 2000) note?: string;
}

export class CommentDto {
  @ApiProperty() @IsString() @Length(1, 2000) body: string;
}

export class LinkAttachmentDto {
  @ApiProperty() @IsString() @Length(1, 200) name: string;
  @ApiProperty() @IsUrl(URL_OPTS) @Length(1, 2000) url: string;
}

export class DailyUpdateInput {
  @ApiProperty() @IsString() @Length(3, 4000, { message: 'Please describe the work done (at least 3 characters)' }) workDone: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(0, 2000) nextSteps?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(0, 2000) blockers?: string | null;
  @ApiProperty({ enum: OWNER_TASK_STATUSES }) @IsIn(OWNER_TASK_STATUSES) status: TaskStatus;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100) progress?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 1 }) @Min(0) @Max(24) hoursSpent?: number | null;
  @ApiPropertyOptional() @IsOptional() @ValidateIf((o) => o.link !== null && o.link !== '') @IsUrl(URL_OPTS) link?: string | null;
}

export class ReviewDto {
  @ApiProperty({ enum: ['ACCEPT', 'CLARIFY'] }) @IsIn(['ACCEPT', 'CLARIFY']) decision: 'ACCEPT' | 'CLARIFY';
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(0, 1000) note?: string;
}

export class TaskListQuery {
  @ApiPropertyOptional({ enum: ['mine', 'assigned', 'team'] }) @IsOptional() @IsIn(['mine', 'assigned', 'team']) view?: 'mine' | 'assigned' | 'team';
  @ApiPropertyOptional({ description: 'A status, or "open" for anything not completed or cancelled' })
  @IsOptional() @IsIn([...TASK_STATUSES, 'open']) status?: TaskStatus | 'open';
  @ApiPropertyOptional() @IsOptional() @IsUUID() projectId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() ownerId?: string;
  @ApiPropertyOptional() @IsOptional() @IsIn(['true', 'false']) overdue?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(0, 100) q?: string;
}

export class SummaryQuery {
  @ApiPropertyOptional({ enum: ['mine', 'team'] }) @IsOptional() @IsIn(['mine', 'team']) view?: 'mine' | 'team';
}

export class UpdateListQuery {
  @ApiPropertyOptional({ enum: ['mine', 'review'] }) @IsOptional() @IsIn(['mine', 'review']) view?: 'mine' | 'review';
  @ApiPropertyOptional() @IsOptional() @Matches(DATE) from?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(DATE) to?: string;
  @ApiPropertyOptional({ enum: ['PENDING', 'ACCEPTED', 'CLARIFICATION'] })
  @IsOptional() @IsIn(['PENDING', 'ACCEPTED', 'CLARIFICATION']) review?: 'PENDING' | 'ACCEPTED' | 'CLARIFICATION';
}
