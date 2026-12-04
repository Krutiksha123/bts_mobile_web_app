import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUrl, IsUUID, Length, Matches, ValidateIf } from 'class-validator';
import { ACHIEVEMENT_CATEGORIES, type AchievementCategory } from '@bts/shared';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const URL_OPTS = { require_protocol: true, protocols: ['http', 'https'] };

export class CreateAchievementDto {
  @ApiPropertyOptional({ description: 'Defaults to yourself' }) @IsOptional() @IsUUID() employeeId?: string;
  @ApiProperty() @IsString() @Length(3, 160) title: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(0, 2000) description?: string | null;
  @ApiPropertyOptional({ enum: ACHIEVEMENT_CATEGORIES }) @IsOptional() @IsIn(ACHIEVEMENT_CATEGORIES) category?: AchievementCategory;
  @ApiProperty() @Matches(DATE) date: string;
  @ApiPropertyOptional() @IsOptional() @ValidateIf((o) => o.evidenceLink !== null && o.evidenceLink !== '') @IsUrl(URL_OPTS) evidenceLink?: string | null;
}

export class UpdateAchievementDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(3, 160) title?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(0, 2000) description?: string | null;
  @ApiPropertyOptional({ enum: ACHIEVEMENT_CATEGORIES }) @IsOptional() @IsIn(ACHIEVEMENT_CATEGORIES) category?: AchievementCategory;
  @ApiPropertyOptional() @IsOptional() @Matches(DATE) date?: string;
  @ApiPropertyOptional() @IsOptional() @ValidateIf((o) => o.evidenceLink !== null && o.evidenceLink !== '') @IsUrl(URL_OPTS) evidenceLink?: string | null;
}

export class AchievementDecisionDto {
  @ApiProperty({ enum: ['APPROVE', 'REJECT'] }) @IsIn(['APPROVE', 'REJECT']) decision: 'APPROVE' | 'REJECT';
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(0, 1000) note?: string;
}

export class AchievementListQuery {
  @ApiPropertyOptional({ enum: ['mine', 'review', 'team', 'wall'] }) @IsOptional() @IsIn(['mine', 'review', 'team', 'wall']) view?: 'mine' | 'review' | 'team' | 'wall';
  @ApiPropertyOptional() @IsOptional() @IsUUID() employeeId?: string;
  @ApiPropertyOptional({ enum: ['PENDING', 'APPROVED', 'REJECTED'] }) @IsOptional() @IsIn(['PENDING', 'APPROVED', 'REJECTED']) status?: 'PENDING' | 'APPROVED' | 'REJECTED';
  @ApiPropertyOptional() @IsOptional() @Matches(DATE) from?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(DATE) to?: string;
}
