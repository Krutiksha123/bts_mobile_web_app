import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Length, Matches, Max, Min } from 'class-validator';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export class ApplyLeaveDto {
  @ApiProperty() @IsUUID() leaveTypeId: string;
  @ApiProperty({ example: '2026-12-15' }) @Matches(DATE, { message: 'startDate must be YYYY-MM-DD' }) startDate: string;
  @ApiProperty({ example: '2026-12-16' }) @Matches(DATE, { message: 'endDate must be YYYY-MM-DD' }) endDate: string;
  @ApiPropertyOptional({ description: 'Half a day; only for single-day requests' }) @IsOptional() @IsBoolean() halfDay?: boolean;
  @ApiProperty() @IsString() @Length(3, 500, { message: 'Please give a reason (3-500 characters)' }) reason: string;
}

export class LeaveListQuery {
  @ApiPropertyOptional({ enum: ['mine', 'approvals', 'team'], default: 'mine' })
  @IsOptional()
  @IsIn(['mine', 'approvals', 'team'])
  view?: 'mine' | 'approvals' | 'team';

  @ApiPropertyOptional({ enum: ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'] })
  @IsOptional()
  @IsIn(['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'])
  status?: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';

  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(2000) @Max(2100) year?: number;
}

export class CalendarQuery {
  @ApiPropertyOptional({ example: '2026-12' })
  @IsOptional()
  @Matches(MONTH, { message: 'month must be YYYY-MM' })
  month?: string;

  @ApiPropertyOptional() @IsOptional() @IsUUID() departmentId?: string;
}

export class YearQuery {
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(2000) @Max(2100) year?: number;
}

export class CreateLeaveTypeDto {
  @ApiProperty({ example: 'CL' }) @Matches(/^[A-Z]{2,6}$/, { message: 'Code must be 2-6 capital letters' }) code: string;
  @ApiProperty({ example: 'Casual Leave' }) @IsString() @Length(2, 60) name: string;
  @ApiPropertyOptional({ description: 'Days per year; leave empty for unlimited (e.g. loss of pay)', nullable: true })
  @IsOptional() @IsNumber({ maxDecimalPlaces: 1 }) @Min(0) @Max(365) annualQuota?: number | null;
  @ApiPropertyOptional({ description: 'Max days carried into the next year' })
  @IsOptional() @IsNumber({ maxDecimalPlaces: 1 }) @Min(0) @Max(365) carryForward?: number;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isPaid?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() allowHalfDay?: boolean;
}

export class UpdateLeaveTypeDto extends PartialType(CreateLeaveTypeDto) {
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
}

export class AdjustBalanceDto {
  @ApiProperty() @Type(() => Number) @IsInt() @Min(2000) @Max(2100) year: number;
  @ApiProperty({ description: 'Days added (positive) or removed (negative) on top of the allocation' })
  @IsNumber({ maxDecimalPlaces: 1 }) @Min(-365) @Max(365) adjustment: number;
  @ApiProperty() @IsString() @Length(3, 300) reason: string;
}

export class CreateHolidayDto {
  @ApiProperty({ example: '2026-12-25' }) @Matches(DATE, { message: 'date must be YYYY-MM-DD' }) date: string;
  @ApiProperty({ example: 'Christmas' }) @IsString() @Length(2, 80) name: string;
  @ApiPropertyOptional({ description: 'Optional (restricted) holiday: not counted as a company holiday' }) @IsOptional() @IsBoolean() optional?: boolean;
}
