import { Injectable } from '@nestjs/common';
import { isUniqueViolation } from '../common/prisma-errors';
import type { Prisma, VerificationStatus } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

const WITH_USER = {
  user: { select: { id: true, name: true, email: true, nrp: true } },
  decidedBy: { select: { id: true, name: true } },
} satisfies Prisma.StudentVerificationInclude;

const LIVE: VerificationStatus[] = ['PENDING', 'APPROVED'];

/** US-14 Mahasiswa TC verification requests. */
@Injectable()
export class VerificationRepository {
  constructor(private readonly prisma: PrismaService) {}

  latestFor(userId: string) {
    return this.prisma.studentVerification.findFirst({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      include: WITH_USER,
    });
  }

  async isApproved(userId: string): Promise<boolean> {
    return (
      (await this.prisma.studentVerification.count({ where: { userId, status: 'APPROVED' } })) > 0
    );
  }

  async hasActiveMembership(userId: string): Promise<boolean> {
    const count = await this.prisma.membership.count({
      where: { userId, endedAt: null, period: { isActive: true } },
    });
    return count > 0;
  }

  /** The NRP already belongs to another account, or to another user's live request. */
  async nrpTaken(nrp: string, userId: string): Promise<boolean> {
    const [users, requests] = await this.prisma.$transaction([
      this.prisma.user.count({ where: { nrp, id: { not: userId } } }),
      this.prisma.studentVerification.count({
        where: { nrp, status: { in: LIVE }, userId: { not: userId } },
      }),
    ]);
    return users + requests > 0;
  }

  /** Null when a concurrent request won the partial unique index (one live request per user and NRP). */
  async create(data: { userId: string; nrp: string; batchYear: number }) {
    try {
      return await this.prisma.studentVerification.create({ data, include: WITH_USER });
    } catch (e) {
      if (isUniqueViolation(e)) return null;
      throw e;
    }
  }

  findById(id: string) {
    return this.prisma.studentVerification.findUnique({ where: { id }, include: WITH_USER });
  }

  async list(
    filter: { status?: VerificationStatus; batchYear?: number; q?: string },
    page: { skip: number; take: number },
    orderBy: Prisma.StudentVerificationOrderByWithRelationInput,
  ) {
    const where: Prisma.StudentVerificationWhereInput = {
      status: filter.status,
      batchYear: filter.batchYear,
      ...(filter.q && {
        OR: [
          { nrp: { contains: filter.q } },
          { user: { name: { contains: filter.q, mode: 'insensitive' } } },
        ],
      }),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.studentVerification.findMany({
        where,
        include: WITH_USER,
        orderBy,
        ...page,
      }),
      this.prisma.studentVerification.count({ where }),
    ]);
    return { data, total };
  }

  /**
   * Moves the request from `from` to `to` only if it is still in `from` (another Admin may have decided in
   * between). An approval also stores the NRP on the account, in the same transaction. Returns false when the
   * request had moved on or the NRP was taken meanwhile; the service answers 409.
   */
  async decide(
    id: string,
    from: VerificationStatus,
    data: { status: VerificationStatus; reason: string | null; decidedById: string },
  ): Promise<boolean> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const moved = await tx.studentVerification.updateMany({
          where: { id, status: from },
          data: { ...data, decidedAt: new Date() },
        });
        if (moved.count === 0) return false;
        if (data.status === 'APPROVED') {
          const request = await tx.studentVerification.findUniqueOrThrow({ where: { id } });
          await tx.user.update({ where: { id: request.userId }, data: { nrp: request.nrp } });
        }
        return true;
      });
    } catch (e) {
      if (isUniqueViolation(e)) return false;
      throw e;
    }
  }
}
