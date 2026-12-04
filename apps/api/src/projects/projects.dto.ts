import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayUnique, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Min, ValidateIf, ValidateNested } from 'class-validator';
import { PROJECT_STATUSES, type ProjectStatus } from '@bts/shared';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export class CreateProjectDto {
  @ApiProperty({ example: 'BMS-01' }) @Matches(/^[A-Z0-9-]{2,20}$/, { message: 'Code must be 2-20 capital letters, digits or -' }) code: string;
  @ApiProperty() @IsString() @Length(2, 120) name: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(0, 120) client?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(0, 2000) description?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsUUID() ownerId?: string | null;
  @ApiPropertyOptional() @IsOptional() @ValidateIf((o) => o.startDate !== null) @Matches(DATE) startDate?: string | null;
  @ApiPropertyOptional() @IsOptional() @ValidateIf((o) => o.endDate !== null) @Matches(DATE) endDate?: string | null;
  @ApiPropertyOptional({ enum: PROJECT_STATUSES }) @IsOptional() @IsIn(PROJECT_STATUSES) status?: ProjectStatus;
}

export class UpdateProjectDto extends PartialType(CreateProjectDto) {}

export class MemberDto {
  @ApiProperty() @IsUUID() employeeId: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(0, 60) role?: string | null;
}

export class SetMembersDto {
  @ApiProperty({ type: [MemberDto] })
  @IsArray()
  @ArrayUnique((m: MemberDto) => m.employeeId)
  @ValidateNested({ each: true })
  @Type(() => MemberDto)
  members: MemberDto[];
}

export class CreateMilestoneDto {
  @ApiProperty() @IsString() @Length(2, 120) title: string;
  @ApiPropertyOptional() @IsOptional() @ValidateIf((o) => o.dueDate !== null) @Matches(DATE) dueDate?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) sortOrder?: number;
}

export class UpdateMilestoneDto extends PartialType(CreateMilestoneDto) {
  @ApiPropertyOptional({ description: 'Mark done (true) or reopen (false)' }) @IsOptional() @IsBoolean() done?: boolean;
}

export class ProjectListQuery {
  @ApiPropertyOptional({ enum: PROJECT_STATUSES }) @IsOptional() @IsIn(PROJECT_STATUSES) status?: ProjectStatus;
  @ApiPropertyOptional({ description: 'Only projects I own or belong to' }) @IsOptional() @IsIn(['true', 'false']) mine?: string;
}
