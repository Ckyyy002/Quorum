import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination';
import { trim } from '../../common/transforms';

const STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'REVOKED'] as const;

/** US-14.1. The batch year range (2000 … this year) is checked by the service, because "this year" moves. */
export class RequestVerificationDto {
  @ApiProperty({ example: '5025241147', description: '10 digits.' })
  @Matches(/^\d{10}$/, { message: 'nrp must be 10 digits' })
  nrp!: string;

  @ApiProperty({ example: 2024 })
  @Type(() => Number)
  @IsInt()
  batchYear!: number;
}

/** Reject and revoke must tell the applicant why. */
export class VerificationReasonDto {
  @ApiProperty({ example: 'NRP tidak terdaftar di data jurusan' })
  @Transform(trim)
  @IsString()
  @MinLength(10, { message: 'reason must explain the decision (at least 10 characters)' })
  @MaxLength(500)
  reason!: string;
}

/** US-14.2 AC1: filter by status and batch, search name or NRP. */
export class ListVerificationsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: STATUSES })
  @IsOptional()
  @IsIn(STATUSES)
  status?: (typeof STATUSES)[number];

  @ApiPropertyOptional({ example: 2024 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  batchYear?: number;
}
