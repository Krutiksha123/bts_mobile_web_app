import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID, Length, Matches, ValidateIf } from 'class-validator';
import { WORK_MODES, type WorkMode } from '@bts/shared';

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export class CheckInDto {
  @ApiPropertyOptional({ enum: WORK_MODES, description: 'Defaults to the employee profile work mode' })
  @IsOptional()
  @IsIn(WORK_MODES)
  workMode?: WorkMode;

  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @IsString()
  @Length(0, 200)
  note?: string;
}

export class MonthQuery {
  @ApiPropertyOptional({ example: '2026-12' })
  @IsOptional()
  @Matches(MONTH, { message: 'month must be YYYY-MM' })
  month?: string;
}

export class RegisterQuery {
  @ApiPropertyOptional({ example: '2026-12-03' })
  @IsOptional()
  @Matches(DATE, { message: 'date must be YYYY-MM-DD' })
  date?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  departmentId?: string;
}

export class CreateCorrectionDto {
  @ApiProperty({ example: '2026-12-02' })
  @Matches(DATE, { message: 'date must be YYYY-MM-DD' })
  date: string;

  @ApiPropertyOptional({ example: '09:25' })
  @ValidateIf((o) => o.requestedCheckIn !== undefined && o.requestedCheckIn !== null)
  @Matches(HHMM, { message: 'Check-in time must be HH:MM' })
  requestedCheckIn?: string | null;

  @ApiPropertyOptional({ example: '18:40' })
  @ValidateIf((o) => o.requestedCheckOut !== undefined && o.requestedCheckOut !== null)
  @Matches(HHMM, { message: 'Check-out time must be HH:MM' })
  requestedCheckOut?: string | null;

  @ApiProperty()
  @IsString()
  @Length(5, 500, { message: 'Please give a reason (5-500 characters)' })
  reason: string;
}

export class DecisionDto {
  @ApiProperty({ enum: ['APPROVE', 'REJECT'] })
  @IsIn(['APPROVE', 'REJECT'])
  decision: 'APPROVE' | 'REJECT';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(0, 500)
  note?: string;
}

export class CorrectionListQuery {
  @ApiPropertyOptional({ enum: ['mine', 'review'], default: 'mine' })
  @IsOptional()
  @IsIn(['mine', 'review'])
  view?: 'mine' | 'review';

  @ApiPropertyOptional({ enum: ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'] })
  @IsOptional()
  @IsIn(['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'])
  status?: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
}
