import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination';
import { trim } from '../../common/transforms';
import { COMMUNITY_KINDS, type CommunityKind } from '../domain/community';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MESSAGE = 'must be a day like 2026-12-10';

/** US-18.1: multipart fields next to the optional `file` logo (image ≤ 2 MB). */
export class CreateCommunityDto {
  @ApiProperty({ example: 'TC Futsal' })
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(100)
  name!: string;

  @ApiProperty({ enum: COMMUNITY_KINDS })
  @IsIn(COMMUNITY_KINDS)
  kind!: CommunityKind;

  @ApiProperty({ example: 'Latihan futsal tiap Jumat sore di lapangan ITS.' })
  @Transform(trim)
  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  description!: string;

  @ApiProperty({ example: 'Budi (0812-3456-7890)' })
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(150)
  contactPerson!: string;
}

export class UpdateCommunityDto extends PartialType(CreateCommunityDto) {}

/** US-18.3: archived communities are listed only with `archived=true`. */
export class ListCommunitiesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: COMMUNITY_KINDS })
  @IsOptional()
  @IsIn(COMMUNITY_KINDS)
  kind?: CommunityKind;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsIn([true, false])
  archived?: boolean;
}

/** US-18.2: multipart fields next to the optional `file` poster (image ≤ 2 MB). */
export class CreateCommunityEventDto {
  @ApiProperty()
  @IsUUID()
  communityId!: string;

  @ApiProperty({ example: 'Sparing futsal TC vs SI' })
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(150)
  title!: string;

  @ApiProperty({ example: 'Sparing persahabatan, terbuka untuk semua angkatan.' })
  @Transform(trim)
  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  description!: string;

  @ApiProperty({ example: '2026-12-12T15:00:00+07:00', description: 'Start, with its UTC offset.' })
  @IsISO8601({ strict: true })
  startsAt!: string;

  @ApiProperty({ example: '2026-12-12T17:00:00+07:00' })
  @IsISO8601({ strict: true })
  endsAt!: string;

  @ApiProperty({ example: 'Lapangan futsal ITS' })
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(150)
  place!: string;

  @ApiPropertyOptional({ example: 'https://forms.gle/…', description: 'Empty string clears it.' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && value.trim() === '' ? null : trim({ value }),
  )
  @ValidateIf((_, value) => value !== null)
  @IsUrl({ require_protocol: true, protocols: ['http', 'https'] })
  @MaxLength(500)
  signupLink?: string | null;
}

/** US-18.2: an event stays with its community; every other field may change. */
export class UpdateCommunityEventDto extends PartialType(
  OmitType(CreateCommunityEventDto, ['communityId']),
) {}

/** US-18.3: upcoming events by default (soonest first); `past=true` is the archive (latest first). */
export class ListCommunityEventsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  communityId?: string;

  @ApiPropertyOptional({ enum: COMMUNITY_KINDS })
  @IsOptional()
  @IsIn(COMMUNITY_KINDS)
  kind?: CommunityKind;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsIn([true, false])
  past?: boolean;

  @ApiPropertyOptional({
    example: '2026-12-01',
    description: 'Events starting on or after this WIB day.',
  })
  @IsOptional()
  @Matches(DAY, { message: `from ${DAY_MESSAGE}` })
  @IsDateString({ strict: true }, { message: `from ${DAY_MESSAGE}` })
  from?: string;

  @ApiPropertyOptional({
    example: '2026-12-31',
    description: 'Events starting on or before this WIB day.',
  })
  @IsOptional()
  @Matches(DAY, { message: `to ${DAY_MESSAGE}` })
  @IsDateString({ strict: true }, { message: `to ${DAY_MESSAGE}` })
  to?: string;
}
