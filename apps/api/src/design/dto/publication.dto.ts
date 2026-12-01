import { ApiProperty, ApiPropertyOptional, OmitType, PickType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination';
import { trim } from '../../common/transforms';
import { SOCIAL_PLATFORMS, type SocialPlatform } from '../domain/publication';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** US-23.3: the requester asks Biro Sosial Media to post an approved design. */
export class CreatePublicationDto {
  @ApiProperty({ enum: SOCIAL_PLATFORMS })
  @IsIn(SOCIAL_PLATFORMS)
  platform!: SocialPlatform;

  @ApiProperty({ example: 'Open recruitment panitia sudah dibuka! Daftar lewat link di bio.' })
  @Transform(trim)
  @IsString()
  @MinLength(5)
  @MaxLength(2200)
  caption!: string;

  @ApiProperty({
    example: '2026-12-12T19:00:00+07:00',
    description: 'When to post, with its offset.',
  })
  @IsISO8601({ strict: true })
  scheduledAt!: string;
}

/** US-23.3 (decided by the user): Biro Sosial Media may move the slot while the post waits. */
export class ReschedulePublicationDto extends PickType(CreatePublicationDto, ['scheduledAt']) {}

/** US-23.4: the post went out; its public link. */
export class PostPublicationDto {
  @ApiProperty({ example: 'https://www.instagram.com/p/…' })
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(500)
  postLink!: string;
}

/** US-23.4: engagement for the publication-product evaluation; every number is a count. */
export class EngagementDto {
  @ApiProperty({ example: 1200 })
  @IsInt()
  @Min(0)
  reach!: number;

  @ApiProperty({ example: 150 })
  @IsInt()
  @Min(0)
  likes!: number;

  @ApiProperty({ example: 12 })
  @IsInt()
  @Min(0)
  comments!: number;
}

/** US-23.4: the calendar between two inclusive WIB days (at most 42, a month view). */
export class PublicationCalendarQueryDto {
  @ApiProperty({ example: '2026-11-30' })
  @Matches(DAY, { message: 'from must be a day like 2026-11-30' })
  @IsDateString({ strict: true }, { message: 'from must be a day like 2026-11-30' })
  from!: string;

  @ApiProperty({ example: '2027-01-10' })
  @Matches(DAY, { message: 'to must be a day like 2027-01-10' })
  @IsDateString({ strict: true }, { message: 'to must be a day like 2027-01-10' })
  to!: string;

  @ApiPropertyOptional({ enum: SOCIAL_PLATFORMS, description: 'Omit for every platform.' })
  @IsOptional()
  @IsIn(SOCIAL_PLATFORMS)
  platform?: SocialPlatform;
}

/** US-23.5: multipart fields next to the optional `file` photo (JPG/PNG, ≤ 10 MB). */
export class CreateDocumentationDto {
  @ApiProperty({ example: 'Sesi pembukaan' })
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  title!: string;

  @ApiPropertyOptional({
    example: 'https://youtu.be/…',
    description: 'A video, instead of a photo',
  })
  @IsOptional()
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(500)
  videoLink?: string;

  @ApiPropertyOptional({ description: 'The design request of this proker it documents' })
  @IsOptional()
  @IsUUID()
  designRequestId?: string;
}

/** `?q=` searches the title. */
export class ListDocumentationQueryDto extends OmitType(PaginationQueryDto, ['sort'] as const) {}
