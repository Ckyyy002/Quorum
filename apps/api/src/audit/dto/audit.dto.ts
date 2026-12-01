import { ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { IsDateString, IsIn, IsOptional, IsUUID, Matches } from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination';
import type { AuditEntity } from '../../common/audit.events';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const AUDIT_ENTITIES: readonly AuditEntity[] = ['PROKER', 'TASK', 'DOCUMENT'];

/** US-12.1 AC1: filter by actor, entity and WIB day range (both inclusive), newest first. */
export class ListAuditLogsQueryDto extends OmitType(PaginationQueryDto, ['q', 'sort'] as const) {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  actorId?: string;

  @ApiPropertyOptional({ enum: AUDIT_ENTITIES })
  @IsOptional()
  @IsIn(AUDIT_ENTITIES)
  entity?: AuditEntity;

  @ApiPropertyOptional({ description: 'One proker, task or document' })
  @IsOptional()
  @IsUUID()
  entityId?: string;

  @ApiPropertyOptional({ example: '2026-12-01' })
  @IsOptional()
  @Matches(DAY, { message: 'from must be a day like 2026-12-01' })
  @IsDateString({ strict: true }, { message: 'from must be a day like 2026-12-01' })
  from?: string;

  @ApiPropertyOptional({ example: '2026-12-31' })
  @IsOptional()
  @Matches(DAY, { message: 'to must be a day like 2026-12-31' })
  @IsDateString({ strict: true }, { message: 'to must be a day like 2026-12-31' })
  to?: string;
}
