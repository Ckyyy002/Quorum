import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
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
import { EVENT_AUDIENCES, type EventAudience } from '../domain/internal-event';

/** Multipart sends numbers as text; an empty quota means "no limit". */
const optionalQuota = ({ value }: { value: unknown }) =>
  value === '' || value === null ? null : typeof value === 'string' ? Number(value) : value;

/** US-20.1: multipart fields next to the optional `file` poster (image ≤ 2 MB). */
export class CreateInternalEventDto {
  @ApiProperty({ example: 'Makrab Kabinet Niat Baik' })
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(150)
  name!: string;

  @ApiProperty({ example: 'Malam keakraban fungsionaris dan mahasiswa TC.' })
  @Transform(trim)
  @IsString()
  @MinLength(10)
  @MaxLength(3000)
  description!: string;

  @ApiProperty({ example: '2026-12-19T18:00:00+07:00' })
  @IsISO8601({ strict: true })
  startsAt!: string;

  @ApiProperty({ example: '2026-12-19T22:00:00+07:00' })
  @IsISO8601({ strict: true })
  endsAt!: string;

  @ApiProperty({ example: 'Aula Informatika' })
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(150)
  place!: string;

  @ApiProperty({ enum: EVENT_AUDIENCES })
  @IsIn(EVENT_AUDIENCES)
  audience!: EventAudience;

  @ApiPropertyOptional({ example: 80, nullable: true, description: 'Empty or null = no limit.' })
  @IsOptional()
  @Transform(optionalQuota)
  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(1)
  @Max(10_000)
  quota?: number | null;

  @ApiProperty({ example: '2026-12-17T23:59:00+07:00' })
  @IsISO8601({ strict: true })
  registrationDeadline!: string;
}

export class UpdateInternalEventDto extends PartialType(CreateInternalEventDto) {}

/** US-20.2: upcoming by default; `past=true` lists events that have ended. */
export class ListInternalEventsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsIn([true, false])
  past?: boolean;
}

/** US-20.3: the token from the rotating QR on the IA screen. */
export class EventCheckInDto {
  @ApiProperty()
  @IsString()
  @MaxLength(200)
  token!: string;
}
