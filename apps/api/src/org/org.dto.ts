import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, Min } from 'class-validator';

export class CreateDepartmentDto {
  @ApiProperty({ example: 'Engineering' })
  @IsString()
  @Length(2, 80)
  name: string;

  @ApiProperty({ example: 'ENG' })
  @Matches(/^[A-Z0-9_-]{2,12}$/, { message: 'Code must be 2-12 upper-case letters, digits, - or _' })
  code: string;

  @ApiPropertyOptional({ description: 'Employee id of the Head of Department' })
  @IsOptional()
  @IsUUID()
  headId?: string | null;
}

export class UpdateDepartmentDto extends PartialType(CreateDepartmentDto) {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateDesignationDto {
  @ApiProperty({ example: 'Software Engineer' })
  @IsString()
  @Length(2, 80)
  title: string;

  @ApiPropertyOptional({ description: 'Seniority level, 1 = most junior' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(20)
  level?: number | null;
}

export class UpdateDesignationDto extends PartialType(CreateDesignationDto) {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
