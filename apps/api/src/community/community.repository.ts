import { Injectable } from '@nestjs/common';
import { isUniqueViolation } from '../common/prisma-errors';
import type { CommunityKind, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { EVIDENCE_FILE_SELECT } from '../upload/upload.repository';

const COMMUNITY_SELECT = {
  id: true,
  name: true,
  kind: true,
  description: true,
  contactPerson: true,
  archivedAt: true,
  createdAt: true,
  updatedAt: true,
  logo: { select: EVIDENCE_FILE_SELECT },
} satisfies Prisma.CommunitySelect;

const EVENT_SELECT = {
  id: true,
  title: true,
  description: true,
  startsAt: true,
  endsAt: true,
  place: true,
  signupLink: true,
  createdAt: true,
  updatedAt: true,
  poster: { select: EVIDENCE_FILE_SELECT },
  community: { select: { id: true, name: true, kind: true, archivedAt: true } },
} satisfies Prisma.CommunityEventSelect;

export type CommunityWrite = Omit<
  Prisma.CommunityUncheckedCreateInput,
  'id' | 'createdAt' | 'updatedAt' | 'archivedAt'
>;
export type EventWrite = Omit<
  Prisma.CommunityEventUncheckedCreateInput,
  'id' | 'createdAt' | 'updatedAt'
>;

export interface EventFilter {
  communityId?: string;
  kind?: CommunityKind;
  /** Upcoming or past (on endsAt) and the requested start-day range. */
  endsAt: { gt: Date } | { lte: Date };
  startsAt?: { gte?: Date; lt?: Date };
  q?: string;
}

/** US-18 communities and their events. Null from a write means the community name is taken (409). */
@Injectable()
export class CommunityRepository {
  constructor(private readonly prisma: PrismaService) {}

  async createCommunity(data: CommunityWrite) {
    try {
      return await this.prisma.community.create({ data, select: COMMUNITY_SELECT });
    } catch (e) {
      if (isUniqueViolation(e)) return null;
      throw e;
    }
  }

  async updateCommunity(id: string, data: Partial<CommunityWrite>) {
    try {
      return await this.prisma.community.update({
        where: { id },
        data,
        select: COMMUNITY_SELECT,
      });
    } catch (e) {
      if (isUniqueViolation(e)) return null;
      throw e;
    }
  }

  findCommunity(id: string) {
    return this.prisma.community.findUnique({ where: { id }, select: COMMUNITY_SELECT });
  }

  /** The facts a write decides on: does it exist, is it archived, which logo it has. */
  findCommunityState(id: string) {
    return this.prisma.community.findUnique({
      where: { id },
      select: { archivedAt: true, logoFileId: true },
    });
  }

  async listCommunities(
    filter: { kind?: CommunityKind; q?: string; archived: boolean },
    page: { skip: number; take: number },
  ) {
    const where: Prisma.CommunityWhereInput = {
      kind: filter.kind,
      archivedAt: filter.archived ? { not: null } : null,
      ...(filter.q && { name: { contains: filter.q, mode: 'insensitive' } }),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.community.findMany({
        where,
        select: COMMUNITY_SELECT,
        orderBy: { name: 'asc' },
        ...page,
      }),
      this.prisma.community.count({ where }),
    ]);
    return { data, total };
  }

  /** False when it was archived already (or meanwhile). */
  async archiveCommunity(id: string, userId: string): Promise<boolean> {
    const { count } = await this.prisma.community.updateMany({
      where: { id, archivedAt: null },
      data: { archivedAt: new Date(), updatedById: userId },
    });
    return count > 0;
  }

  createEvent(data: EventWrite) {
    return this.prisma.communityEvent.create({ data, select: EVENT_SELECT });
  }

  updateEvent(id: string, data: Partial<EventWrite>) {
    return this.prisma.communityEvent.update({ where: { id }, data, select: EVENT_SELECT });
  }

  findEvent(id: string) {
    return this.prisma.communityEvent.findUnique({ where: { id }, select: EVENT_SELECT });
  }

  findEventState(id: string) {
    return this.prisma.communityEvent.findUnique({
      where: { id },
      select: { startsAt: true, endsAt: true, posterFileId: true },
    });
  }

  async listEvents(
    filter: EventFilter,
    page: { skip: number; take: number },
    orderBy: Prisma.CommunityEventOrderByWithRelationInput,
  ) {
    const where: Prisma.CommunityEventWhereInput = {
      communityId: filter.communityId,
      endsAt: filter.endsAt,
      startsAt: filter.startsAt,
      ...(filter.kind && { community: { kind: filter.kind } }),
      ...(filter.q && {
        OR: [
          { title: { contains: filter.q, mode: 'insensitive' } },
          { place: { contains: filter.q, mode: 'insensitive' } },
        ],
      }),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.communityEvent.findMany({ where, select: EVENT_SELECT, orderBy, ...page }),
      this.prisma.communityEvent.count({ where }),
    ]);
    return { data, total };
  }
}
