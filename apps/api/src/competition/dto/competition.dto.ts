import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination';
import { trim } from '../../common/transforms';
import {
  COMPETITION_CATEGORIES,
  COMPETITION_LEVELS,
  COMPETITION_STATUSES,
  type CompetitionCategory,
  type CompetitionLevel,
  type CompetitionStatus,
} from '../domain/competition';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MESSAGE = 'must be a day like 2026-12-10';

/** US-17.1: multipart fields next to the optional `poster` image (≤ 2 MB). */
export class CreateCompetitionDto {
  @ApiProperty({ example: 'Gemastik XIX' })
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(150)
  name!: string;

  @ApiProperty({ example: 'Puspresnas Kemdikbudristek' })
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  organizer!: string;

  @ApiProperty({ enum: COMPETITION_CATEGORIES })
  @IsIn(COMPETITION_CATEGORIES)
  category!: CompetitionCategory;

  @ApiProperty({ enum: COMPETITION_LEVELS })
  @IsIn(COMPETITION_LEVELS)
  level!: CompetitionLevel;

  @ApiProperty({ example: '2026-12-20', description: 'Last day to register (WIB).' })
  @Matches(DAY, { message: `registrationDeadline ${DAY_MESSAGE}` })
  @IsDateString({ strict: true }, { message: `registrationDeadline ${DAY_MESSAGE}` })
  registrationDeadline!: string;

  @ApiProperty({ example: 150000, description: 'Integer rupiah; 0 = free.' })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000_000)
  fee!: number;

  @ApiProperty({ example: 'https://gemastik.kemdikbud.go.id' })
  @Transform(trim)
  @IsUrl({ require_protocol: true, protocols: ['http', 'https'] })
  @MaxLength(500)
  link!: string;
}

/** US-17.2: any subset of the fields, plus an optional new poster. */
export class UpdateCompetitionDto extends PartialType(CreateCompetitionDto) {}

/** US-17.3: filters; archived competitions appear only when searching (`q`). */
export class ListCompetitionsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: COMPETITION_CATEGORIES })
  @IsOptional()
  @IsIn(COMPETITION_CATEGORIES)
  category?: CompetitionCategory;

  @ApiPropertyOptional({ enum: COMPETITION_LEVELS })
  @IsOptional()
  @IsIn(COMPETITION_LEVELS)
  level?: CompetitionLevel;

  @ApiPropertyOptional({ enum: COMPETITION_STATUSES })
  @IsOptional()
  @IsIn(COMPETITION_STATUSES)
  status?: CompetitionStatus;

  @ApiPropertyOptional({ example: '2026-12-01' })
  @IsOptional()
  @Matches(DAY, { message: `deadlineFrom ${DAY_MESSAGE}` })
  @IsDateString({ strict: true }, { message: `deadlineFrom ${DAY_MESSAGE}` })
  deadlineFrom?: string;

  @ApiPropertyOptional({ example: '2026-12-31' })
  @IsOptional()
  @Matches(DAY, { message: `deadlineTo ${DAY_MESSAGE}` })
  @IsDateString({ strict: true }, { message: `deadlineTo ${DAY_MESSAGE}` })
  deadlineTo?: string;
}
