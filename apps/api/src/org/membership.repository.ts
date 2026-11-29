import { Injectable } from '@nestjs/common';
import { isUniqueViolation } from '../common/prisma-errors';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/**
 * The writes that end memberships (US-2.4), shared by "end membership" and account deactivation (US-2.10). Runs
 * inside the caller's transaction: the membership ends, it stops being PIC (the proker then "needs PIC"), leaves
 * every committee (and so the default invitees of its meetings), and its unfinished tasks need a new assignee;
 * DONE tasks keep who did them.
 */
export async function endMemberships(tx: Prisma.TransactionClient, ids: string[]): Promise<void> {
  const mine = { in: ids };
  await tx.membership.updateMany({
    where: { id: mine, endedAt: null },
    data: { endedAt: new Date() },
  });
  await tx.proker.updateMany({ where: { picMembershipId: mine }, data: { picMembershipId: null } });
  await tx.prokerCommitteeMember.deleteMany({ where: { membershipId: mine } });
  await tx.task.updateMany({
    where: { assigneeMembershipId: mine, status: { not: 'DONE' } },
    data: { assigneeMembershipId: null },
  });
}

export const MEMBERSHIP_INCLUDE = {
  user: { select: { id: true, name: true, email: true, nrp: true, avatarFileId: true } },
  department: { select: { id: true, name: true, code: true, kind: true } },
  biro: { select: { id: true, name: true, code: true } },
  kesekjenan: { select: { id: true, code: true, name: true } },
  coversKesekjenan: { select: { id: true, code: true, name: true } },
} satisfies Prisma.MembershipInclude;

export interface MembershipFilter {
  periodId?: string;
  departmentId?: string;
  position?: Prisma.MembershipWhereInput['position'];
  activeOnly: boolean;
  q?: string;
}

@Injectable()
export class MembershipRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    filter: MembershipFilter,
    page: { skip: number; take: number },
    orderBy: Prisma.MembershipOrderByWithRelationInput,
  ) {
    const where: Prisma.MembershipWhereInput = {
      periodId: filter.periodId,
      departmentId: filter.departmentId,
      position: filter.position,
      ...(filter.activeOnly && { endedAt: null }),
      ...(filter.q && {
        user: {
          OR: [
            { name: { contains: filter.q, mode: 'insensitive' } },
            { email: { contains: filter.q, mode: 'insensitive' } },
            { nrp: { contains: filter.q } },
          ],
        },
      }),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.membership.findMany({ where, include: MEMBERSHIP_INCLUDE, orderBy, ...page }),
      this.prisma.membership.count({ where }),
    ]);
    return { data, total };
  }

  findById(id: string) {
    return this.prisma.membership.findUnique({ where: { id }, include: MEMBERSHIP_INCLUDE });
  }

  findUser(id: string) {
    return this.prisma.user.findUnique({
      where: { id },
      select: { id: true, deactivatedAt: true },
    });
  }

  /** Units with the fields the position rules and the same-period check need. */
  findUnits(ids: {
    departmentId?: string;
    biroId?: string;
    kesekjenanId?: string;
    coversKesekjenanId?: string;
  }) {
    const kesekjenan = (id?: string) =>
      id
        ? this.prisma.kesekjenan.findUnique({
            where: { id },
            select: { id: true, periodId: true },
          })
        : Promise.resolve(null);
    // findUnique with an undefined id would throw, so absent ids resolve to null without a query.
    return Promise.all([
      ids.departmentId
        ? this.prisma.department.findUnique({
            where: { id: ids.departmentId },
            select: { id: true, kind: true, periodId: true },
          })
        : Promise.resolve(null),
      ids.biroId
        ? this.prisma.biro.findUnique({
            where: { id: ids.biroId },
            select: { id: true, departmentId: true, department: { select: { periodId: true } } },
          })
        : Promise.resolve(null),
      kesekjenan(ids.kesekjenanId),
      kesekjenan(ids.coversKesekjenanId),
    ]);
  }

  /** Null when a seat index or the one-active-membership index rejects it (→ 409). */
  async create(data: Prisma.MembershipUncheckedCreateInput) {
    try {
      return await this.prisma.membership.create({ data, include: MEMBERSHIP_INCLUDE });
    } catch (e) {
      if (isUniqueViolation(e)) return null;
      throw e;
    }
  }

  async update(id: string, data: Prisma.MembershipUncheckedUpdateInput) {
    try {
      return await this.prisma.membership.update({
        where: { id },
        data,
        include: MEMBERSHIP_INCLUDE,
      });
    } catch (e) {
      if (isUniqueViolation(e)) return null;
      throw e;
    }
  }

  /** Ends the membership with everything that goes with it (`endMemberships`), in one transaction (US-2.4). */
  end(id: string) {
    return this.prisma.$transaction(async (tx) => {
      await endMemberships(tx, [id]);
      return tx.membership.findUniqueOrThrow({ where: { id }, include: MEMBERSHIP_INCLUDE });
    });
  }

  /** For GET /me: the active membership in the active period, with its units and the proker I lead. */
  findActiveForUser(userId: string) {
    return this.prisma.membership.findFirst({
      where: { userId, endedAt: null, period: { isActive: true } },
      include: {
        period: { select: { id: true, name: true } },
        department: {
          select: {
            id: true,
            name: true,
            code: true,
            kind: true,
            kesekjenan: { select: { id: true, code: true, name: true } },
          },
        },
        biro: { select: { id: true, name: true, code: true } },
        kesekjenan: { select: { id: true, code: true, name: true } },
        coversKesekjenan: { select: { id: true, code: true, name: true } },
        prokersAsPic: { where: { deletedAt: null }, select: { id: true, name: true } },
      },
    });
  }
}
