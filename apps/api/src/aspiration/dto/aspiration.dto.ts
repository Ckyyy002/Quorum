import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination';
import { trim } from '../../common/transforms';
import {
  ASPIRATION_CATEGORIES,
  ASPIRATION_STATUSES,
  TRACKING_CODE_PATTERN,
  type AspirationCategory,
  type AspirationStatus,
} from '../domain/aspiration';

/** US-16.1: multipart fields next to the optional `file` (≤ 5 MB). */
export class CreateAspirationDto {
  @ApiProperty({ enum: ASPIRATION_CATEGORIES })
  @IsIn(ASPIRATION_CATEGORIES)
  category!: AspirationCategory;

  @ApiProperty({ example: 'AC ruang IF-105 mati' })
  @Transform(trim)
  @IsString()
  @MinLength(5)
  @MaxLength(150)
  title!: string;

  @ApiProperty({ example: 'Sudah dua minggu AC di IF-105 tidak menyala saat kuliah siang.' })
  @Transform(trim)
  @IsString()
  @MinLength(20, { message: 'body must describe the aspiration (at least 20 characters)' })
  @MaxLength(5000)
  body!: string;

  @ApiPropertyOptional({
    default: false,
    description: 'Stores no author at all; follow it with the returned tracking code.',
  })
  @IsOptional()
  // Multipart sends every field as text, so "true"/"false" are turned into booleans here.
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  anonymous: boolean = false;
}

/** US-16.2: every status change carries a written response. */
export class RespondAspirationDto {
  @ApiProperty({ enum: ASPIRATION_STATUSES, description: 'The new status.' })
  @IsIn(ASPIRATION_STATUSES)
  status!: AspirationStatus;

  @ApiProperty({ example: 'Sudah kami sampaikan ke Kaprodi; perbaikan dijadwalkan minggu depan.' })
  @Transform(trim)
  @IsString()
  @MinLength(10, { message: 'body must be a real response (at least 10 characters)' })
  @MaxLength(2000)
  body!: string;
}

/** US-16.2: hiding an inappropriate aspiration needs a reason. */
export class HideAspirationDto {
  @ApiProperty({ example: 'Berisi serangan pribadi ke dosen' })
  @Transform(trim)
  @IsString()
  @MinLength(10, { message: 'reason must explain the decision (at least 10 characters)' })
  @MaxLength(500)
  reason!: string;
}

/** US-16.3: filter by category and status, search title and body. */
export class ListAspirationsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ASPIRATION_CATEGORIES })
  @IsOptional()
  @IsIn(ASPIRATION_CATEGORIES)
  category?: AspirationCategory;

  @ApiPropertyOptional({ enum: ASPIRATION_STATUSES })
  @IsOptional()
  @IsIn(ASPIRATION_STATUSES)
  status?: AspirationStatus;
}

/** US-16.4: the code is case-insensitive when typed by hand. */
export class TrackingCodeParamDto {
  @ApiProperty({ example: 'ASP-7KQ2-M9XD' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @Matches(TRACKING_CODE_PATTERN, { message: 'code must look like ASP-XXXX-XXXX' })
  code!: string;
}
