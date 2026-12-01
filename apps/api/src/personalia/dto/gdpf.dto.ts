import { ApiProperty, ApiPropertyOptional, OmitType, PartialType, PickType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination';
import { trim } from '../../common/transforms';
import {
  GDPF_ASPECTS,
  INDICATOR_KINDS,
  RATER_RELATIONS,
  type GdpfAspect,
  type IndicatorKind,
  type RaterRelation,
} from '../domain/gdpf';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** US-24.1: a sub-value under one of the four aspects. */
export class CreateSubValueDto {
  @ApiProperty({ enum: GDPF_ASPECTS })
  @IsIn(GDPF_ASPECTS)
  aspect!: GdpfAspect;

  @ApiProperty({ example: 'Pengembangan diri' })
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(100)
  name!: string;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(99)
  sortOrder?: number;
}

export class UpdateSubValueDto extends PartialType(CreateSubValueDto) {}

/** US-24.1: an indicator of a sub-value; the weight is its share inside the sub-value. */
export class CreateIndicatorDto {
  @ApiProperty()
  @IsUUID()
  subValueId!: string;

  @ApiProperty({ example: 'Aktif berbagi ilmu di biro' })
  @Transform(trim)
  @IsString()
  @MinLength(5)
  @MaxLength(300)
  label!: string;

  @ApiProperty({ enum: INDICATOR_KINDS })
  @IsIn(INDICATOR_KINDS)
  kind!: IndicatorKind;

  @ApiProperty({ example: 20, minimum: 1, maximum: 100 })
  @IsInt()
  @Min(1)
  @Max(100)
  weight!: number;
}

/** The sub-value and kind stay; label and weight change, and `active: false` retires the indicator. */
export class UpdateIndicatorDto extends PartialType(
  OmitType(CreateIndicatorDto, ['subValueId', 'kind'] as const),
) {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

/** US-24.2: a semester assessment; both days are WIB days and inclusive. */
export class CreateAssessmentDto {
  @ApiProperty({ example: 'GDPF Semester Ganjil 2026' })
  @Transform(trim)
  @IsString()
  @MinLength(5)
  @MaxLength(100)
  name!: string;

  @ApiProperty({ example: '2026-12-10' })
  @Matches(DAY, { message: 'opensOn must be a day like 2026-12-10' })
  @IsDateString({ strict: true }, { message: 'opensOn must be a day like 2026-12-10' })
  opensOn!: string;

  @ApiProperty({ example: '2026-12-20', description: 'The last day ratings are taken' })
  @Matches(DAY, { message: 'lastDay must be a day like 2026-12-20' })
  @IsDateString({ strict: true }, { message: 'lastDay must be a day like 2026-12-20' })
  lastDay!: string;
}

/** US-24.2: Personalia adds a rater the plan missed. */
export class CreateAssignmentDto {
  @ApiProperty()
  @IsUUID()
  raterMembershipId!: string;

  @ApiProperty()
  @IsUUID()
  rateeMembershipId!: string;

  @ApiProperty({ enum: RATER_RELATIONS })
  @IsIn(RATER_RELATIONS)
  relation!: RaterRelation;
}

export class ListAssignmentsQueryDto extends OmitType(PaginationQueryDto, ['sort'] as const) {
  @ApiPropertyOptional({ description: 'Only the raters of this membership' })
  @IsOptional()
  @IsUUID()
  rateeMembershipId?: string;
}

export class MemberSearchQueryDto extends PickType(PaginationQueryDto, ['q'] as const) {}

export class RatingItemDto {
  @ApiProperty()
  @IsUUID()
  indicatorId!: string;

  @ApiProperty({ minimum: 1, maximum: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  score!: number;

  @ApiPropertyOptional({ example: 'Selalu membantu staf baru.' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  comment?: string;
}

/** US-24.3: every active 360 indicator, once; replaces the earlier answers. */
export class SaveRatingsDto {
  @ApiProperty({ type: [RatingItemDto] })
  @ValidateNested({ each: true })
  @Type(() => RatingItemDto)
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  ratings!: RatingItemDto[];
}

export class ObjectiveScoreItemDto {
  @ApiProperty()
  @IsUUID()
  indicatorId!: string;

  @ApiProperty({ minimum: 1, maximum: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  score!: number;

  @ApiPropertyOptional({ example: 'Kehadiran rapat 92%.' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  note?: string;
}

/** US-24.4: Personalia's scores for some or all active objective indicators; each one given is replaced. */
export class SaveObjectiveScoresDto {
  @ApiProperty({ type: [ObjectiveScoreItemDto] })
  @ValidateNested({ each: true })
  @Type(() => ObjectiveScoreItemDto)
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  scores!: ObjectiveScoreItemDto[];
}

/** US-24.5: a 1-on-1 held by the Personalia member who records it. */
export class CreateOneOnOneDto {
  @ApiProperty({ example: '2026-12-12', description: 'WIB day, not in the future' })
  @Matches(DAY, { message: 'heldOn must be a day like 2026-12-12' })
  @IsDateString({ strict: true }, { message: 'heldOn must be a day like 2026-12-12' })
  heldOn!: string;

  @ApiProperty({ example: 'Membahas beban kerja di biro dan target semester depan.' })
  @Transform(trim)
  @IsString()
  @MinLength(10)
  @MaxLength(3000)
  summary!: string;

  @ApiPropertyOptional({ example: 'Ikut pelatihan public speaking bulan depan.' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  followUp?: string;
}

export class ListReportsQueryDto extends PickType(PaginationQueryDto, ['page', 'limit'] as const) {}
