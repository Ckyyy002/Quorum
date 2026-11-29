import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface CalendarFilter {
  from: Date;
  /** Exclusive: 00:00 WIB of the day after `to`. */
  before: Date;
  kesekjenanId?: string;
  departmentId?: string;
}

/** Live, not cancelled proker of the active period: the ones that take a day on the calendar. */
const LIVE_PROKER = {
  deletedAt: null,
  status: { not: 'CANCELLED' },
  department: { period: { isActive: true } },
} satisfies Prisma.ProkerWhereInput;

function invitedOrOrganizing(userId: string): Prisma.MeetingWhereInput {
  const mine: Prisma.MembershipWhereInput = { userId, period: { isActive: true } };
  return { OR: [{ invitations: { some: { membership: mine } } }, { organizer: mine }] };
}

/** US-8.5: reads proker and meetings of the active period; no writes. */
@Injectable()
export class CalendarRepository {
  constructor(private readonly prisma: PrismaService) {}

  prokerEvents(filter: CalendarFilter) {
    return this.prisma.proker.findMany({
      where: {
        ...LIVE_PROKER,
        eventDate: { gte: filter.from, lt: filter.before },
        departmentId: filter.departmentId,
        department: { ...LIVE_PROKER.department, kesekjenanId: filter.kesekjenanId },
      },
      select: {
        id: true,
        name: true,
        type: true,
        eventDate: true,
        department: { select: { id: true, name: true } },
      },
      orderBy: [{ eventDate: 'asc' }, { name: 'asc' }],
    });
  }

  /** Every proker event day in the range, unfiltered: a clash is about the whole cabinet (AC2). */
  async prokerDays(from: Date, before: Date): Promise<Date[]> {
    const rows = await this.prisma.proker.findMany({
      where: { ...LIVE_PROKER, eventDate: { gte: from, lt: before } },
      select: { eventDate: true },
    });
    // The range filter already excludes proker without a date; the type guard only narrows the type.
    return rows.map((r) => r.eventDate).filter((d): d is Date => d !== null);
  }

  /** `userId` null = every meeting (Ketua, Sekjen Adm, Admin); otherwise only invited or organized ones. */
  meetingEvents(filter: CalendarFilter, userId: string | null) {
    return this.prisma.meeting.findMany({
      where: {
        AND: [
          {
            period: { isActive: true },
            status: { not: 'CANCELLED' },
            startsAt: { gte: filter.from, lt: filter.before },
          },
          userId ? invitedOrOrganizing(userId) : {},
          // A biro meeting belongs to the biro's department; a department meeting to its kesekjenan.
          filter.departmentId
            ? {
                OR: [
                  { departmentId: filter.departmentId },
                  { biro: { departmentId: filter.departmentId } },
                ],
              }
            : {},
          filter.kesekjenanId
            ? {
                OR: [
                  { kesekjenanId: filter.kesekjenanId },
                  { department: { kesekjenanId: filter.kesekjenanId } },
                  { biro: { department: { kesekjenanId: filter.kesekjenanId } } },
                ],
              }
            : {},
        ],
      },
      select: {
        id: true,
        title: true,
        type: true,
        startsAt: true,
        durationMin: true,
        location: true,
      },
      orderBy: { startsAt: 'asc' },
    });
  }
}
