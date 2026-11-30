import { Injectable } from '@nestjs/common';
import type { AspirationCategory, AspirationStatus, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { EVIDENCE_FILE_SELECT } from '../upload/upload.repository';

/** US-16.3: what every Mahasiswa TC sees. Never the author, the tracking code or the file. */
export const PUBLIC_SELECT = {
  id: true,
  category: true,
  title: true,
  body: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  responses: {
    select: { id: true, status: true, body: true, createdAt: true },
    orderBy: { createdAt: 'asc' },
  },
} satisfies Prisma.AspirationSelect;

/** US-16.4: the author also sees the tracking code and their file. */
export const AUTHOR_SELECT = {
  ...PUBLIC_SELECT,
  trackingCode: true,
  file: { select: EVIDENCE_FILE_SELECT },
} satisfies Prisma.AspirationSelect;

/** US-16.2: SW sees who wrote a named aspiration, who responded, and why one was hidden. */
export const SW_SELECT = {
  ...PUBLIC_SELECT,
  hiddenAt: true,
  hiddenReason: true,
  file: { select: EVIDENCE_FILE_SELECT },
  author: { select: { id: true, name: true } },
  responses: {
    select: {
      id: true,
      status: true,
      body: true,
      createdAt: true,
      responder: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: 'asc' },
  },
} satisfies Prisma.AspirationSelect;

export interface AspirationFilter {
  category?: AspirationCategory;
  status?: AspirationStatus;
  q?: string;
  authorId?: string;
  /** Only SW lists hidden aspirations. */
  includeHidden: boolean;
}

/** US-16 aspirations. The only module that reads or writes the Aspiration tables. */
@Injectable()
export class AspirationRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(data: {
    authorId: string | null;
    trackingCode: string;
    category: AspirationCategory;
    title: string;
    body: string;
    fileId: string | null;
  }) {
    return this.prisma.aspiration.create({ data, select: AUTHOR_SELECT });
  }

  // shortcut: plain ILIKE without a trigram index (ADR-0006 indexes proker and documents only); add
  // gin_trgm_ops indexes on title and body if the list grows past a few thousand rows.
  private where(filter: AspirationFilter): Prisma.AspirationWhereInput {
    return {
      category: filter.category,
      status: filter.status,
      authorId: filter.authorId,
      ...(!filter.includeHidden && { hiddenAt: null }),
      ...(filter.q && {
        OR: [
          { title: { contains: filter.q, mode: 'insensitive' } },
          { body: { contains: filter.q, mode: 'insensitive' } },
        ],
      }),
    };
  }

  async list<S extends Prisma.AspirationSelect>(
    filter: AspirationFilter,
    page: { skip: number; take: number },
    orderBy: Prisma.AspirationOrderByWithRelationInput,
    select: S,
  ) {
    const where = this.where(filter);
    const [data, total] = await this.prisma.$transaction([
      this.prisma.aspiration.findMany({ where, select, orderBy, ...page }),
      this.prisma.aspiration.count({ where }),
    ]);
    return { data, total };
  }

  /** US-16.3: counts per category and per status of the visible aspirations. */
  async stats() {
    const where = { hiddenAt: null };
    const [byCategory, byStatus] = await this.prisma.$transaction([
      this.prisma.aspiration.groupBy({
        by: ['category'],
        where,
        _count: { _all: true },
        orderBy: { category: 'asc' },
      }),
      this.prisma.aspiration.groupBy({
        by: ['status'],
        where,
        _count: { _all: true },
        orderBy: { status: 'asc' },
      }),
    ]);
    return { byCategory, byStatus };
  }

  findById<S extends Prisma.AspirationSelect>(id: string, select: S) {
    return this.prisma.aspiration.findUnique({ where: { id }, select });
  }

  /** Outside SW a hidden aspiration does not exist (decided by the user). */
  findVisible(id: string) {
    return this.prisma.aspiration.findFirst({
      where: { id, hiddenAt: null },
      select: PUBLIC_SELECT,
    });
  }

  findByCode(trackingCode: string) {
    return this.prisma.aspiration.findFirst({
      where: { trackingCode, hiddenAt: null },
      select: AUTHOR_SELECT,
    });
  }

  /** The facts a response, hide or download decides on. */
  findState(id: string) {
    return this.prisma.aspiration.findUnique({
      where: { id },
      select: {
        status: true,
        title: true,
        hiddenAt: true,
        fileId: true,
        authorId: true,
        author: { select: { id: true, name: true, email: true } },
      },
    });
  }

  /**
   * Moves the aspiration from `from` to `data.status` and records the response, in one transaction. False when
   * another SW member moved it meanwhile; the service answers 409.
   */
  respond(
    id: string,
    from: AspirationStatus,
    data: { status: AspirationStatus; body: string; responderId: string },
  ): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const moved = await tx.aspiration.updateMany({
        where: { id, status: from },
        data: { status: data.status },
      });
      if (moved.count === 0) return false;
      await tx.aspirationResponse.create({ data: { aspirationId: id, ...data } });
      return true;
    });
  }

  /** False when it was hidden already. */
  async hide(id: string, reason: string): Promise<boolean> {
    const { count } = await this.prisma.aspiration.updateMany({
      where: { id, hiddenAt: null },
      data: { hiddenAt: new Date(), hiddenReason: reason },
    });
    return count > 0;
  }
}
