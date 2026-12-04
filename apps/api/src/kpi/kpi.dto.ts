import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUrl, IsUUID, Length, Matches, Max, Min, ValidateIf,
} from 'class-validator';
import { KPI_DIRECTIONS, KPI_PERIODS, type KpiDirection, type KpiPeriod } from '@bts/shared';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const URL_OPTS = { require_protocol: true, protocols: ['http', 'https'] };

export class KpiTemplateInput {
  @ApiProperty() @IsString() @Length(2, 160) title: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(0, 2000) description?: string | null;
  @ApiPropertyOptional({ example: '%' }) @IsOptional() @IsString() @Length(0, 30) unit?: string | null;
  @ApiPropertyOptional({ enum: KPI_DIRECTIONS }) @IsOptional() @IsIn(KPI_DIRECTIONS) direction?: KpiDirection;
  @ApiPropertyOptional() @IsOptional() @ValidateIf((o) => o.defaultTarget !== null) @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) defaultTarget?: number | null;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100) weightage?: number;
  @ApiPropertyOptional({ enum: KPI_PERIODS }) @IsOptional() @IsIn(KPI_PERIODS) period?: KpiPeriod;
  @ApiPropertyOptional({ description: 'How the value is measured' }) @IsOptional() @IsString() @Length(0, 500) measurement?: string | null;
  @ApiPropertyOptional() @IsOptional() @ValidateIf((o) => o.departmentId !== null) @IsUUID() departmentId?: string | null;
  @ApiPropertyOptional() @IsOptional() @ValidateIf((o) => o.designationId !== null) @IsUUID() designationId?: string | null;
}

export class UpdateKpiTemplateDto extends PartialType(KpiTemplateInput) {
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
}

export class AssignKpiDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() templateId?: string;
  @ApiProperty({ description: 'One KPI is created for each employee' })
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @ArrayUnique() @IsUUID('all', { each: true }) employeeIds: string[];
  @ApiPropertyOptional({ description: 'Defaults to the template title' }) @IsOptional() @IsString() @Length(2, 160) title?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(0, 2000) description?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(0, 30) unit?: string | null;
  @ApiPropertyOptional({ enum: KPI_DIRECTIONS }) @IsOptional() @IsIn(KPI_DIRECTIONS) direction?: KpiDirection;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) target?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100) weightage?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(0, 500) measurement?: string | null;
  @ApiProperty() @Matches(DATE) periodStart: string;
  @ApiProperty() @Matches(DATE) periodEnd: string;
}

export class UpdateKpiDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(2, 160) title?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(0, 2000) description?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(0, 30) unit?: string | null;
  @ApiPropertyOptional({ enum: KPI_DIRECTIONS }) @IsOptional() @IsIn(KPI_DIRECTIONS) direction?: KpiDirection;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) target?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100) weightage?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(0, 500) measurement?: string | null;
  @ApiPropertyOptional() @IsOptional() @Matches(DATE) periodStart?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(DATE) periodEnd?: string;
  @ApiPropertyOptional({ enum: ['ACTIVE', 'CLOSED'] }) @IsOptional() @IsIn(['ACTIVE', 'CLOSED']) status?: 'ACTIVE' | 'CLOSED';
}

export class KpiProgressDto {
  @ApiProperty({ description: 'The current measured value (not an increment)' }) @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) value: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(0, 1000) note?: string | null;
  @ApiPropertyOptional() @IsOptional() @ValidateIf((o) => o.evidenceLink !== null && o.evidenceLink !== '') @IsUrl(URL_OPTS) evidenceLink?: string | null;
  @ApiPropertyOptional({ description: 'Defaults to today' }) @IsOptional() @Matches(DATE) date?: string;
}

export class KpiListQuery {
  @ApiPropertyOptional({ enum: ['mine', 'team'] }) @IsOptional() @IsIn(['mine', 'team']) view?: 'mine' | 'team';
  @ApiPropertyOptional() @IsOptional() @IsUUID() employeeId?: string;
  @ApiPropertyOptional({ enum: ['ACTIVE', 'CLOSED'] }) @IsOptional() @IsIn(['ACTIVE', 'CLOSED']) status?: 'ACTIVE' | 'CLOSED';
  @ApiPropertyOptional({ description: 'Only KPIs whose period overlaps from..to' }) @IsOptional() @Matches(DATE) from?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(DATE) to?: string;
}
