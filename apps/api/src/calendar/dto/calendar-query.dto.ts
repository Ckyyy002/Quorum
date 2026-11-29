import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsIn, IsOptional, IsUUID, Matches } from 'class-validator';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const CALENDAR_KINDS = ['PROKER', 'MEETING'] as const;
export type CalendarKind = (typeof CALENDAR_KINDS)[number];

/** US-8.5 AC1. `from` and `to` are inclusive WIB days, at most 42 days apart (a month view). */
export class CalendarQueryDto {
  @ApiProperty({ example: '2026-11-30' })
  @Matches(DAY, { message: 'from must be a day like 2026-11-30' })
  @IsDateString({ strict: true }, { message: 'from must be a day like 2026-11-30' })
  from!: string;

  @ApiProperty({ example: '2027-01-10' })
  @Matches(DAY, { message: 'to must be a day like 2027-01-10' })
  @IsDateString({ strict: true }, { message: 'to must be a day like 2027-01-10' })
  to!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  kesekjenanId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  departmentId?: string;

  @ApiPropertyOptional({ enum: CALENDAR_KINDS, description: 'Omit for both.' })
  @IsOptional()
  @IsIn(CALENDAR_KINDS)
  kind?: CalendarKind;
}
