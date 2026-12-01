import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination';
import { trim } from '../../common/transforms';
import {
  DESIGN_KINDS,
  DESIGN_STATUSES,
  type DesignKind,
  type DesignStatus,
} from '../domain/design';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** US-23.1: multipart fields next to the optional `file` brief attachment (≤ 10 MB). */
export class CreateDesignRequestDto {
  @ApiProperty({ enum: DESIGN_KINDS })
  @IsIn(DESIGN_KINDS)
  kind!: DesignKind;

  @ApiProperty({ example: 'Poster open recruitment panitia, nuansa biru HMTC, sertakan QR form.' })
  @Transform(trim)
  @IsString()
  @MinLength(10)
  @MaxLength(3000)
  brief!: string;

  @ApiProperty({ example: '1080×1350 PNG' })
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  size!: string;

  @ApiProperty({ example: '2026-12-15', description: 'WIB day, at least 3 days from today' })
  @Matches(DAY, { message: 'deadline must be a day like 2026-12-15' })
  @IsDateString({ strict: true }, { message: 'deadline must be a day like 2026-12-15' })
  deadline!: string;
}

/** US-23.2, 23.3: one endpoint for every step; the domain table decides who may make which move. */
export class MoveDesignDto {
  @ApiProperty({ enum: DESIGN_STATUSES })
  @IsIn(DESIGN_STATUSES)
  status!: DesignStatus;

  @ApiPropertyOptional({ description: 'Reason to reject, or what to change in a revision (≥ 10)' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  note?: string;

  @ApiPropertyOptional({ description: 'Required to accept: a Biro Creative Design membership' })
  @IsOptional()
  @IsUUID()
  designerMembershipId?: string;
}

/** US-23.2: the result as a file (multipart `file`, ≤ 10 MB), a link (e.g. a video), or both. */
export class DesignResultDto {
  @ApiPropertyOptional({ example: 'https://drive.google.com/…' })
  @IsOptional()
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(500)
  resultLink?: string;
}

export class ListDesignRequestsQueryDto extends OmitType(PaginationQueryDto, ['sort'] as const) {
  @ApiPropertyOptional({ enum: DESIGN_STATUSES })
  @IsOptional()
  @IsIn(DESIGN_STATUSES)
  status?: DesignStatus;

  @ApiPropertyOptional({ enum: DESIGN_KINDS })
  @IsOptional()
  @IsIn(DESIGN_KINDS)
  kind?: DesignKind;
}
