import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination';
import { trim } from '../../common/transforms';
import { PROGRAM_STATUSES, type ProgramStatus } from '../domain/program';

/** US-15.1 (JSON). The window is checked by `windowProblem`, the quota against registrants by `quotaProblem`. */
export class CreateProgramDto {
  @ApiProperty({ example: 'Kelas Data Science Dasar' })
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(150)
  name!: string;

  @ApiProperty({ example: 'Empat sesi pengenalan Python dan analisis data untuk mahasiswa TC.' })
  @Transform(trim)
  @IsString()
  @MinLength(10)
  @MaxLength(3000)
  description!: string;

  @ApiPropertyOptional({ example: [2024, 2025], description: 'Empty or missing = every batch' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(2000, { each: true })
  @Max(2100, { each: true })
  targetBatches?: number[];

  @ApiPropertyOptional({ example: 30, nullable: true, description: 'null = no limit' })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsInt()
  @Min(1)
  quota?: number | null;

  @ApiProperty({ example: '2026-12-02T08:00:00+07:00' })
  @IsISO8601({ strict: true })
  registrationOpensAt!: string;

  @ApiProperty({ example: '2026-12-09T23:59:00+07:00' })
  @IsISO8601({ strict: true })
  registrationClosesAt!: string;

  @ApiProperty({ example: 75, description: 'Attendance % of all sessions needed to pass' })
  @IsInt()
  @Min(1)
  @Max(100)
  passThreshold!: number;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  selective?: boolean;
}

/** `selective` is fixed once created: switching it would leave registrations in a state the rule never made. */
export class UpdateProgramDto extends PartialType(
  OmitType(CreateProgramDto, ['selective'] as const),
) {}

export class ListProgramsQueryDto extends OmitType(PaginationQueryDto, ['sort'] as const) {
  @ApiPropertyOptional({ enum: PROGRAM_STATUSES })
  @IsOptional()
  @IsIn(PROGRAM_STATUSES)
  status?: ProgramStatus;
}

/** US-15.1, 15.3: one session of a program. */
export class CreateSessionDto {
  @ApiProperty({ example: 'Sesi 1: Python dasar' })
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(150)
  title!: string;

  @ApiProperty({ example: '2026-12-12T13:00:00+07:00' })
  @IsISO8601({ strict: true })
  startsAt!: string;

  @ApiProperty({ example: '2026-12-12T15:00:00+07:00' })
  @IsISO8601({ strict: true })
  endsAt!: string;

  @ApiProperty({ example: 'Lab Pemrograman TC' })
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  place!: string;
}

export class UpdateSessionDto extends PartialType(CreateSessionDto) {}

export const DECISIONS = ['ACCEPTED', 'REJECTED'] as const;

/** US-15.3: SRD's selection on a selective program. */
export class DecisionDto {
  @ApiProperty({ enum: DECISIONS })
  @IsIn(DECISIONS)
  status!: (typeof DECISIONS)[number];
}
