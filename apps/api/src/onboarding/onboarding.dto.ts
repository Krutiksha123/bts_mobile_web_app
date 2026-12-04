import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, Min, ValidateIf } from 'class-validator';
import { ONBOARDING_OWNERS, type OnboardingOwner } from '@bts/shared';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export class TemplateItemInput {
  @ApiProperty() @IsString() @Length(2, 160) title: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(0, 1000) description?: string | null;
  @ApiPropertyOptional({ enum: ONBOARDING_OWNERS }) @IsOptional() @IsIn(ONBOARDING_OWNERS) owner?: OnboardingOwner;
  @ApiPropertyOptional({ description: 'The employee uploads a document; HR verifies it' }) @IsOptional() @IsBoolean() isDocument?: boolean;
  @ApiPropertyOptional({ description: 'Days after the joining date (negative = before)' }) @IsOptional() @Type(() => Number) @IsInt() @Min(-60) @Max(180) dueOffsetDays?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(0) sortOrder?: number;
}

export class UpdateTemplateItemDto extends PartialType(TemplateItemInput) {
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
}

export class StartOnboardingDto {
  @ApiProperty() @IsUUID() employeeId: string;
}

export class ChecklistItemInput {
  @ApiProperty() @IsString() @Length(2, 160) title: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(0, 1000) description?: string | null;
  @ApiPropertyOptional({ enum: ONBOARDING_OWNERS }) @IsOptional() @IsIn(ONBOARDING_OWNERS) owner?: OnboardingOwner;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isDocument?: boolean;
  @ApiPropertyOptional() @IsOptional() @ValidateIf((o) => o.dueDate !== null) @Matches(DATE) dueDate?: string | null;
}

export class ItemStatusDto {
  @ApiProperty({ enum: ['PENDING', 'SUBMITTED', 'DONE'] }) @IsIn(['PENDING', 'SUBMITTED', 'DONE']) status: 'PENDING' | 'SUBMITTED' | 'DONE';
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(0, 1000) note?: string | null;
}

export class OnboardingListQuery {
  @ApiPropertyOptional({ enum: ['open', 'completed', 'all'] }) @IsOptional() @IsIn(['open', 'completed', 'all']) status?: 'open' | 'completed' | 'all';
}
