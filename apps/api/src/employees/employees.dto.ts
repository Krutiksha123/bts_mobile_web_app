import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayUnique, IsArray, IsDateString, IsEmail, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, Min,
} from 'class-validator';
import { EMPLOYMENT_STATUSES, ROLES, WORK_MODES, type EmploymentStatus, type Role, type WorkMode } from '@bts/shared';

export class CreateEmployeeDto {
  @ApiPropertyOptional({ example: 'BI-0007', description: 'Auto-generated as BI-#### when left out' })
  @IsOptional()
  @Matches(/^[A-Z0-9-]{3,20}$/, { message: 'Employee code must be 3-20 upper-case letters, digits or -' })
  employeeCode?: string;

  @ApiProperty() @IsString() @Length(1, 60) firstName: string;
  @ApiProperty() @IsString() @Length(1, 60) lastName: string;
  @ApiProperty() @IsEmail() workEmail: string;

  @ApiPropertyOptional({ example: '+919876543210' })
  @IsOptional()
  @Matches(/^\+?[0-9 -]{7,20}$/, { message: 'Phone number is not valid' })
  phone?: string | null;

  @ApiProperty({ example: '2026-12-01' }) @IsDateString() dateOfJoining: string;

  @ApiPropertyOptional({ enum: WORK_MODES }) @IsOptional() @IsIn(WORK_MODES) workMode?: WorkMode;
  @ApiPropertyOptional() @IsOptional() @IsUUID() departmentId?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsUUID() designationId?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsUUID() reportingManagerId?: string | null;

  @ApiPropertyOptional({ enum: ROLES, isArray: true, default: ['EMPLOYEE'] })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsIn(ROLES, { each: true })
  roles?: Role[];
}

export class UpdateEmployeeDto extends PartialType(CreateEmployeeDto) {
  @ApiPropertyOptional({ example: '2027-03-31' })
  @IsOptional()
  @IsDateString()
  dateOfExit?: string | null;
}

export class SetStatusDto {
  @ApiProperty({ enum: EMPLOYMENT_STATUSES }) @IsIn(EMPLOYMENT_STATUSES) status: EmploymentStatus;
  @ApiPropertyOptional() @IsOptional() @IsDateString() dateOfExit?: string;
}

export class ListEmployeesQuery {
  @ApiPropertyOptional() @IsOptional() @IsString() search?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() departmentId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() reportingManagerId?: string;
  @ApiPropertyOptional({ enum: EMPLOYMENT_STATUSES }) @IsOptional() @IsIn(EMPLOYMENT_STATUSES) status?: EmploymentStatus;
  @ApiPropertyOptional({ default: 1 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @ApiPropertyOptional({ default: 25 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) pageSize?: number;
}
