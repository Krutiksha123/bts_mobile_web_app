import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, Min, ValidateIf } from 'class-validator';
import { MIS_SECTIONS, REPORT_FREQUENCIES, WEEKDAYS, type MisSection, type ReportFrequency, type Weekday } from '@bts/shared';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const list = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.split(',').filter(Boolean) : value);

export class MisQueryDto {
  @ApiProperty() @Matches(DATE) from: string;
  @ApiProperty() @Matches(DATE) to: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() departmentId?: string;
  @ApiPropertyOptional({ description: 'Comma-separated sections' }) @IsOptional() @Transform(list) @IsArray() @IsIn(MIS_SECTIONS, { each: true }) sections?: MisSection[];
}

export class MisExportQuery extends MisQueryDto {
  @ApiPropertyOptional({ enum: ['xlsx', 'pdf'] }) @IsOptional() @IsIn(['xlsx', 'pdf']) format?: 'xlsx' | 'pdf';
}

export class FileFormatQuery {
  @ApiPropertyOptional({ enum: ['xlsx', 'pdf'] }) @IsOptional() @IsIn(['xlsx', 'pdf']) format?: 'xlsx' | 'pdf';
}

export class ReportScheduleInput {
  @ApiProperty() @IsString() @Length(3, 100) name: string;
  @ApiProperty({ enum: REPORT_FREQUENCIES }) @IsIn(REPORT_FREQUENCIES) frequency: ReportFrequency;
  @ApiProperty({ example: '09:00' }) @Matches(TIME, { message: 'time must be HH:mm' }) time: string;
  @ApiPropertyOptional({ enum: WEEKDAYS }) @ValidateIf((o) => o.frequency === 'WEEKLY') @IsIn(WEEKDAYS) weekday?: Weekday | null;
  @ApiPropertyOptional({ minimum: 1, maximum: 28 }) @ValidateIf((o) => o.frequency === 'MONTHLY') @IsInt() @Min(1) @Max(28) dayOfMonth?: number | null;
  @ApiProperty({ enum: MIS_SECTIONS, isArray: true }) @IsArray() @ArrayMinSize(1) @IsIn(MIS_SECTIONS, { each: true }) sections: MisSection[];
  @ApiProperty({ type: [String] }) @IsArray() @ArrayMinSize(1) @ArrayMaxSize(50) @IsUUID('all', { each: true }) recipientUserIds: string[];
  @ApiPropertyOptional() @IsOptional() @IsBoolean() attachExcel?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() attachPdf?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
}

export class UpdateReportScheduleInput extends PartialType(ReportScheduleInput) {}
