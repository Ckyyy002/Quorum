import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination';
import { trim } from '../../common/transforms';
import {
  DONATION_STATUSES,
  DRIVE_STATUSES,
  type DonationStatus,
  type DriveStatus,
} from '../domain/donation';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MESSAGE = 'must be a day like 2026-12-10';
const MAX_RUPIAH = 1_000_000_000;

/** A WIB day field (`YYYY-MM-DD`). */
function Day(name: string) {
  return (target: object, key: string) => {
    Matches(DAY, { message: `${name} ${DAY_MESSAGE}` })(target, key);
    IsDateString({ strict: true }, { message: `${name} ${DAY_MESSAGE}` })(target, key);
  };
}

/** Multipart sends booleans as text. */
const formBoolean = ({ value }: { value: unknown }) =>
  value === 'true' ? true : value === 'false' ? false : value;

class ListQueryDto extends OmitType(PaginationQueryDto, ['sort'] as const) {}

/** US-22.1: multipart fields next to the optional `file` poster (image ≤ 2 MB). */
export class CreateDriveDto {
  @ApiProperty({ example: 'Galang Dana Banjir Sidoarjo' })
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(150)
  title!: string;

  @ApiProperty({ example: 'Bantuan logistik untuk warga terdampak banjir.' })
  @Transform(trim)
  @IsString()
  @MinLength(10)
  @MaxLength(3000)
  description!: string;

  @ApiProperty({ example: 5_000_000, description: 'Rupiah' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_RUPIAH)
  target!: number;

  @ApiProperty({ example: '2026-12-10' })
  @Day('startsOn')
  startsOn!: string;

  @ApiProperty({ example: '2026-12-24' })
  @Day('endsOn')
  endsOn!: string;

  @ApiProperty({ example: 'BNI 0123456789 a.n. HMTC ITS' })
  @Transform(trim)
  @IsString()
  @MinLength(5)
  @MaxLength(200)
  officialAccount!: string;
}

export class UpdateDriveDto extends PartialType(CreateDriveDto) {}

export class ListDrivesQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: DRIVE_STATUSES })
  @IsOptional()
  @IsIn(DRIVE_STATUSES)
  status?: DriveStatus;
}

/** US-22.2: multipart fields next to the required `file` proof (JPG/PNG/PDF ≤ 2 MB). */
export class CreateDonationDto {
  @ApiProperty({ example: 100_000 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_RUPIAH)
  amount!: number;

  @ApiProperty({ example: '2026-12-11' })
  @Day('transferredOn')
  transferredOn!: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Transform(formBoolean)
  @IsIn([true, false])
  anonymous?: boolean;

  @ApiPropertyOptional({ example: 'Budi TC 2024', description: 'Required unless anonymous' })
  @ValidateIf((o: CreateDonationDto) => o.anonymous !== true)
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  displayName?: string;
}

export const DECISIONS = ['VERIFIED', 'REJECTED'] as const;

/** US-22.3: a rejection needs a reason (checked by `decideProblem`). */
export class DonationDecisionDto {
  @ApiProperty({ enum: DECISIONS })
  @IsIn(DECISIONS)
  status!: (typeof DECISIONS)[number];

  @ApiPropertyOptional({ example: 'Nominal di bukti tidak sama dengan yang dilaporkan.' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class ListDonationsQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: DONATION_STATUSES })
  @IsOptional()
  @IsIn(DONATION_STATUSES)
  status?: DonationStatus;
}

/** US-22.4: multipart fields next to the required `file` proof (image or PDF ≤ 10 MB). */
export class CreateDisbursementDto {
  @ApiProperty({ example: '2026-12-20' })
  @Day('disbursedOn')
  disbursedOn!: string;

  @ApiProperty({ example: 'Posko Desa Tanggulangin' })
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(150)
  recipient!: string;

  @ApiProperty({ example: 1_500_000 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_RUPIAH)
  amount!: number;

  @ApiProperty({ example: 'Beras 100 kg dan air mineral.' })
  @Transform(trim)
  @IsString()
  @MinLength(5)
  @MaxLength(1000)
  description!: string;
}
