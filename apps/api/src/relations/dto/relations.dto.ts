import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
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
} from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination';
import { trim } from '../../common/transforms';
import {
  COLLABORATION_KINDS,
  COLLABORATION_STATUSES,
  PARTNER_KINDS,
  REQUEST_STATUSES,
  type CollaborationKind,
  type CollaborationStatus,
  type PartnerKind,
  type RequestStatus,
} from '../domain/relations';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MESSAGE = 'must be a day like 2026-12-10';

/** `?flag=true|false` arrives as a string; anything else is left for @IsIn to reject. */
const queryBoolean = ({ value }: { value: unknown }) =>
  value === 'true' ? true : value === 'false' ? false : value;

/** These lists have one fixed order each, so `?sort=` is refused rather than ignored. */
class ListQueryDto extends OmitType(PaginationQueryDto, ['sort'] as const) {}

/** US-21.1 */
export class CreatePartnerDto {
  @ApiProperty({ example: 'PT Telkom Indonesia' })
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  name!: string;

  @ApiProperty({ enum: PARTNER_KINDS })
  @IsIn(PARTNER_KINDS)
  kind!: PartnerKind;

  @ApiProperty({ example: 'Rina, HR (0812-3456-7890)' })
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(150)
  contactPerson!: string;

  @ApiPropertyOptional({ example: 'Pernah jadi sponsor Schematics 2025.' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class UpdatePartnerDto extends PartialType(CreatePartnerDto) {}

export class ListPartnersQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: PARTNER_KINDS })
  @IsOptional()
  @IsIn(PARTNER_KINDS)
  kind?: PartnerKind;
}

/** US-21.2: `contact` is accepted only together with `consentToContact: true` (400 otherwise). */
export class CreateAlumnusDto {
  @ApiProperty({ example: 'Andi Pratama' })
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(100)
  name!: string;

  @ApiProperty({ example: 2015 })
  @IsInt()
  @Min(1960)
  @Max(2100)
  batchYear!: number;

  @ApiPropertyOptional({ example: 'Gojek' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(150)
  company?: string;

  @ApiPropertyOptional({ example: 'Engineering Manager' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(150)
  position?: string;

  @ApiPropertyOptional({ example: 'Software engineering' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  field?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  consentToContact?: boolean;

  @ApiPropertyOptional({ example: 'andi@example.com / 0812-…' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(150)
  contact?: string;
}

export class UpdateAlumnusDto extends PartialType(CreateAlumnusDto) {}

export class ListAlumniQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ example: 2015 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  batchYear?: number;
}

/** US-21.3: with exactly one of `partnerId` or `alumnusId`; it starts at PENJAJAKAN. */
export class CreateCollaborationDto {
  @ApiProperty({ example: 'Sponsorship Schematics 2026' })
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(150)
  title!: string;

  @ApiProperty({ enum: COLLABORATION_KINDS })
  @IsIn(COLLABORATION_KINDS)
  kind!: CollaborationKind;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  partnerId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  alumnusId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  prokerId?: string;

  @ApiPropertyOptional({ example: 5_000_000, description: 'Rupiah' })
  @IsOptional()
  @IsInt()
  @Min(0)
  value?: number;

  @ApiPropertyOptional({ example: '2027-06-30', description: 'Last day of the agreement (WIB)' })
  @IsOptional()
  @Matches(DAY, { message: `endDate ${DAY_MESSAGE}` })
  endDate?: string;
}

/** The counterpart is fixed once created; record a new collaboration for another one. */
export class UpdateCollaborationDto extends PartialType(
  OmitType(CreateCollaborationDto, ['partnerId', 'alumnusId'] as const),
) {}

export class CollaborationStatusDto {
  @ApiProperty({ enum: COLLABORATION_STATUSES })
  @IsIn(COLLABORATION_STATUSES)
  status!: CollaborationStatus;
}

export class ListCollaborationsQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: COLLABORATION_STATUSES })
  @IsOptional()
  @IsIn(COLLABORATION_STATUSES)
  status?: CollaborationStatus;

  @ApiPropertyOptional({ enum: COLLABORATION_KINDS })
  @IsOptional()
  @IsIn(COLLABORATION_KINDS)
  kind?: CollaborationKind;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  partnerId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  alumnusId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  prokerId?: string;

  @ApiPropertyOptional({ description: 'Only running ones ending within 30 days' })
  @IsOptional()
  @Transform(queryBoolean)
  @IsIn([true, false])
  endingSoon?: boolean;
}

/** US-21.4: filed by the proker's Kadep/Sekdep at POST /prokers/:id/relation-requests. */
export class CreateRelationRequestDto {
  @ApiProperty({ enum: COLLABORATION_KINDS })
  @IsIn(COLLABORATION_KINDS)
  need!: CollaborationKind;

  @ApiProperty({ example: 'Butuh pembicara alumni bidang data untuk talkshow.' })
  @Transform(trim)
  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  description!: string;

  @ApiProperty({ example: '2026-12-15', description: 'Needed by this WIB day' })
  @Matches(DAY, { message: `deadline ${DAY_MESSAGE}` })
  deadline!: string;
}

/** US-21.4: EA moves the request and may link the collaboration that answers it. */
export class RelationRequestStatusDto {
  @ApiProperty({ enum: REQUEST_STATUSES })
  @IsIn(REQUEST_STATUSES)
  status!: RequestStatus;

  @ApiPropertyOptional({ example: 'Sudah dihubungkan dengan alumni angkatan 2015.' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  response?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  collaborationId?: string;
}

export class ListRelationRequestsQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: REQUEST_STATUSES })
  @IsOptional()
  @IsIn(REQUEST_STATUSES)
  status?: RequestStatus;

  @ApiPropertyOptional({ enum: COLLABORATION_KINDS })
  @IsOptional()
  @IsIn(COLLABORATION_KINDS)
  need?: CollaborationKind;
}
