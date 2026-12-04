import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, Min, ValidateIf } from 'class-validator';
import { REVIEW_STATUSES, type ReviewStatus } from '@bts/shared';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export class CreateReviewDto {
  @ApiProperty() @IsUUID() employeeId: string;
  @ApiProperty({ example: '2026 Q4' }) @IsString() @Length(2, 40) periodLabel: string;
  @ApiProperty() @Matches(DATE) periodStart: string;
  @ApiProperty() @Matches(DATE) periodEnd: string;
  @ApiPropertyOptional() @IsOptional() @Matches(DATE) dueDate?: string;
}

export class UpdateReviewDto {
  @ApiPropertyOptional({ minimum: 1, maximum: 5 }) @IsOptional() @ValidateIf((o) => o.rating !== null) @Type(() => Number) @IsInt() @Min(1) @Max(5) rating?: number | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(0, 4000) strengths?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(0, 4000) improvements?: string | null;
  @ApiPropertyOptional({ description: 'Shared with the employee' }) @IsOptional() @IsString() @Length(0, 4000) feedback?: string | null;
  @ApiPropertyOptional({ description: 'Never shown to the employee' }) @IsOptional() @IsString() @Length(0, 4000) privateNotes?: string | null;
  @ApiPropertyOptional() @IsOptional() @ValidateIf((o) => o.dueDate !== null) @Matches(DATE) dueDate?: string | null;
}

export class SelfAssessmentDto {
  @ApiProperty() @IsString() @Length(3, 4000) selfAssessment: string;
}

export class AcknowledgeDto {
  @ApiPropertyOptional({ description: 'Optional response to the review' }) @IsOptional() @IsString() @Length(0, 2000) note?: string;
}

export class ReviewListQuery {
  @ApiPropertyOptional({ enum: ['mine', 'team'] }) @IsOptional() @IsIn(['mine', 'team']) view?: 'mine' | 'team';
  @ApiPropertyOptional({ enum: REVIEW_STATUSES }) @IsOptional() @IsIn(REVIEW_STATUSES) status?: ReviewStatus;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(1, 40) periodLabel?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() employeeId?: string;
}

export class MeasuredQuery {
  @ApiProperty() @IsUUID() employeeId: string;
  @ApiProperty() @Matches(DATE) from: string;
  @ApiProperty() @Matches(DATE) to: string;
}
