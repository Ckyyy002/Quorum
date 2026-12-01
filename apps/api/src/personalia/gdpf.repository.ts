import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';
import { roleGroupOf } from '../policy/domain/role-group';
import { PrismaService } from '../prisma/prisma.service';
import type { PlannedRater, RatedMember } from './domain/gdpf';

const PERSON = {
  id: true,
  position: true,
  user: { select: { name: true } },
  department: { select: { name: true } },
  biro: { select: { name: true } },
} satisfies Prisma.MembershipSelect;

const ASSIGNMENT_SELECT = {
  id: true,
  relation: true,
  rater: { select: PERSON },
  ratee: { select: PERSON },
  _count: { select: { ratings: true } },
} satisfies Prisma.RaterAssignmentSelect;

/** Active memberships of the active period: the people an assessment covers. */
const ACTIVE_MEMBER = {
  endedAt: null,
  period: { isActive: true },
} satisfies Prisma.MembershipWhereInput;

/** US-24.1–24.3 GDPF indicators, assessments, rater assignments and ratings. */
@Injectable()
export class GdpfRepository {
  constructor(private readonly prisma: PrismaService) {}

  subValues() {
    return this.prisma.gdpfSubValue.findMany({
      orderBy: [{ aspect: 'asc' }, { sortOrder: 'asc' }, { name: 'asc' }],
      select: {
        id: true,
        aspect: true,
        name: true,
        sortOrder: true,
        indicators: {
          orderBy: { createdAt: 'asc' },
          select: { id: true, label: true, kind: true, weight: true, active: true },
        },
      },
    });
  }

  createSubValue(data: Prisma.GdpfSubValueCreateInput) {
    return this.prisma.gdpfSubValue.create({ data });
  }

  updateSubValue(id: string, data: Prisma.GdpfSubValueUpdateInput) {
    return this.prisma.gdpfSubValue.update({ where: { id }, data });
  }

  async subValueExists(id: string): Promise<boolean> {
    return (await this.prisma.gdpfSubValue.count({ where: { id } })) > 0;
  }

  createIndicator(data: Prisma.GdpfIndicatorUncheckedCreateInput) {
    return this.prisma.gdpfIndicator.create({ data });
  }

  updateIndicator(id: string, data: Prisma.GdpfIndicatorUpdateInput) {
    return this.prisma.gdpfIndicator.update({ where: { id }, data });
  }

  /** The windows of every assessment that has not closed yet, to decide the indicator lock. */
  notClosed(now: Date) {
    return this.prisma.assessment.findMany({
      where: { closesAt: { gt: now } },
      select: { opensAt: true, closesAt: true },
    });
  }

  /** US-24.2: active members by name, for Personalia's rater picker. */
  members(q: string | undefined) {
    return this.prisma.membership.findMany({
      where: {
        ...ACTIVE_MEMBER,
        ...(q && { user: { name: { contains: q, mode: 'insensitive' } } }),
      },
      select: PERSON,
      orderBy: { user: { name: 'asc' } },
      take: 20,
    });
  }

  /** Active members flattened for `planRaters`. */
  activeMembers(): Promise<RatedMember[]> {
    return this.prisma.membership
      .findMany({
        where: ACTIVE_MEMBER,
        select: {
          id: true,
          position: true,
          departmentId: true,
          biroId: true,
          kesekjenanId: true,
          department: { select: { kesekjenanId: true } },
        },
      })
      .then((rows) =>
        rows.map((r) => ({
          id: r.id,
          roleGroup: roleGroupOf(r.position),
          departmentId: r.departmentId,
          biroId: r.biroId,
          // A Sekjen Bidang points at the kesekjenan directly; everyone else through the department.
          kesekjenanId: r.kesekjenanId ?? r.department?.kesekjenanId ?? null,
        })),
      );
  }

  async activePeriodId(): Promise<string> {
    return (await this.prisma.period.findFirstOrThrow({ where: { isActive: true } })).id;
  }

  /** The assessment and all its planned raters in one transaction; returns the raters to email. */
  async createAssessment(
    data: { name: string; periodId: string; opensAt: Date; closesAt: Date },
    plan: PlannedRater[],
  ) {
    return this.prisma.$transaction(async (tx) => {
      const assessment = await tx.assessment.create({ data });
      await tx.raterAssignment.createMany({
        data: plan.map((p) => ({ ...p, assessmentId: assessment.id })),
        skipDuplicates: true,
      });
      const raters = await tx.membership.findMany({
        where: { ratingsGiven: { some: { assessmentId: assessment.id } } },
        select: {
          user: { select: { id: true, name: true, email: true } },
          _count: { select: { ratingsGiven: { where: { assessmentId: assessment.id } } } },
        },
      });
      return { assessment, raters };
    });
  }

  assessments() {
    return this.prisma.assessment.findMany({
      orderBy: { opensAt: 'desc' },
      select: {
        id: true,
        name: true,
        opensAt: true,
        closesAt: true,
        _count: { select: { assignments: true } },
      },
    });
  }

  findAssessment(id: string) {
    return this.prisma.assessment.findUnique({
      where: { id },
      select: { id: true, periodId: true, opensAt: true, closesAt: true },
    });
  }

  async assignments(
    assessmentId: string,
    filter: { rateeMembershipId?: string; q?: string },
    page: { skip: number; take: number },
  ) {
    const where: Prisma.RaterAssignmentWhereInput = {
      assessmentId,
      rateeMembershipId: filter.rateeMembershipId,
      ...(filter.q && {
        OR: [
          { ratee: { user: { name: { contains: filter.q, mode: 'insensitive' } } } },
          { rater: { user: { name: { contains: filter.q, mode: 'insensitive' } } } },
        ],
      }),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.raterAssignment.findMany({
        where,
        select: ASSIGNMENT_SELECT,
        orderBy: [{ ratee: { user: { name: 'asc' } } }, { relation: 'asc' }],
        ...page,
      }),
      this.prisma.raterAssignment.count({ where }),
    ]);
    return { data, total };
  }

  /** Whether both memberships are active members of the assessment's period. */
  async bothActive(periodId: string, ids: string[]): Promise<boolean> {
    const count = await this.prisma.membership.count({
      where: { id: { in: ids }, periodId, endedAt: null },
    });
    return count === new Set(ids).size;
  }

  /** Throws a unique violation when the rater already rates this person. */
  createAssignment(data: Prisma.RaterAssignmentUncheckedCreateInput) {
    return this.prisma.raterAssignment.create({ data, select: ASSIGNMENT_SELECT });
  }

  findAssignment(id: string) {
    return this.prisma.raterAssignment.findUnique({
      where: { id },
      select: {
        raterMembershipId: true,
        assessment: { select: { opensAt: true, closesAt: true } },
        _count: { select: { ratings: true } },
      },
    });
  }

  /** Deletes only an assignment nobody has rated yet; false when ratings arrived meanwhile. */
  async deleteUnrated(id: string): Promise<boolean> {
    const { count } = await this.prisma.raterAssignment.deleteMany({
      where: { id, ratings: { none: {} } },
    });
    return count > 0;
  }

  activeSubjectiveIds(): Promise<string[]> {
    return this.prisma.gdpfIndicator
      .findMany({ where: { kind: 'SUBJECTIVE_360', active: true }, select: { id: true } })
      .then((rows) => rows.map((r) => r.id));
  }

  /** Replaces the rater's answers for one person in one transaction. */
  async saveRatings(
    assignmentId: string,
    ratings: { indicatorId: string; score: number; comment?: string }[],
  ) {
    await this.prisma.$transaction([
      this.prisma.rating.deleteMany({ where: { assignmentId } }),
      this.prisma.rating.createMany({
        data: ratings.map((r) => ({ ...r, comment: r.comment || null, assignmentId })),
      }),
    ]);
  }

  /** US-24.3: what I rate in assessments that are not closed, with my answers so far (never who rates me). */
  mine(membershipId: string, now: Date) {
    return this.prisma.raterAssignment.findMany({
      where: { raterMembershipId: membershipId, assessment: { closesAt: { gt: now } } },
      orderBy: [{ assessment: { opensAt: 'asc' } }, { ratee: { user: { name: 'asc' } } }],
      select: {
        id: true,
        relation: true,
        assessment: { select: { id: true, name: true, opensAt: true, closesAt: true } },
        ratee: { select: PERSON },
        ratings: { select: { indicatorId: true, score: true, comment: true } },
      },
    });
  }
}
