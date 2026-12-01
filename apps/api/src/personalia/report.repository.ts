import { Injectable } from '@nestjs/common';
import type { AppreciationCategory, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { ReportScores } from './domain/report';

const PERSON = {
  id: true,
  position: true,
  departmentId: true,
  user: { select: { id: true, name: true } },
  department: { select: { name: true } },
  biro: { select: { name: true } },
} satisfies Prisma.MembershipSelect;

const ONE_ON_ONE_SELECT = {
  id: true,
  heldOn: true,
  summary: true,
  followUp: true,
  pic: { select: { id: true, user: { select: { name: true } } } },
  assessment: { select: { id: true, name: true } },
} satisfies Prisma.OneOnOneSelect;

const REPORT_SELECT = {
  id: true,
  scores: true,
  overall: true,
  publishedAt: true,
  membership: { select: PERSON },
  assessment: { select: { id: true, name: true } },
} satisfies Prisma.SemesterReportSelect;

/** US-24.4–24.6: objective scores and their supporting data, 1-on-1 notes and semester reports. */
@Injectable()
export class ReportRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** The assessment with the first day of its cabinet period (the start of the supporting data). */
  findAssessment(id: string) {
    return this.prisma.assessment.findUnique({
      where: { id },
      select: { id: true, periodId: true, opensAt: true, period: { select: { startDate: true } } },
    });
  }

  /** A member of the assessed period (ended memberships included: they were assessed too). */
  findPerson(periodId: string, membershipId: string) {
    return this.prisma.membership.findFirst({
      where: { id: membershipId, periodId },
      select: PERSON,
    });
  }

  /** US-24.4: invitations to meetings in [from, until) that were not cancelled, with the attendance mark. */
  async invitations(membershipId: string, from: Date, until: Date) {
    const rows = await this.prisma.invitation.findMany({
      where: {
        membershipId,
        meeting: { startsAt: { gte: from, lt: until }, status: { not: 'CANCELLED' } },
      },
      select: {
        meeting: { select: { attendances: { where: { membershipId }, select: { status: true } } } },
      },
    });
    return rows.map((r) => ({
      key: membershipId,
      status: r.meeting.attendances[0]?.status ?? null,
    }));
  }

  /**
   * Tasks assigned to the member with a deadline from `from` on (the domain decides which are due). The filter
   * excludes a null deadline, hence the narrower type.
   */
  tasks(membershipId: string, from: Date) {
    return this.prisma.task.findMany({
      where: { assigneeMembershipId: membershipId, deadline: { gte: from } },
      select: { deadline: true, completedAt: true },
    }) as Promise<{ deadline: Date; completedAt: Date | null }[]>;
  }

  /** Checklist items with a due day of the live proker the member is PIC of (the filter excludes null days). */
  checklist(membershipId: string, from: Date) {
    return this.prisma.checklistItem.findMany({
      where: {
        dueDate: { gte: from },
        proker: { picMembershipId: membershipId, deletedAt: null },
      },
      select: { dueDate: true, doneAt: true },
    }) as Promise<{ dueDate: Date; doneAt: Date | null }[]>;
  }

  /** Deadline steps of the live documents the member's account wrote. */
  documentSteps(userId: string, from: Date) {
    return this.prisma.stepDeadline.findMany({
      where: { dueDate: { gte: from }, document: { authorId: userId, deletedAt: null } },
      select: { dueDate: true, doneAt: true },
    });
  }

  objectiveScores(assessmentId: string, membershipId: string) {
    return this.prisma.objectiveScore.findMany({
      where: { assessmentId, membershipId },
      select: { indicatorId: true, score: true, note: true },
    });
  }

  /** Which of `ids` are active objective indicators. */
  async activeObjectiveIds(ids: string[]): Promise<Set<string>> {
    const rows = await this.prisma.gdpfIndicator.findMany({
      where: { id: { in: ids }, kind: 'OBJECTIVE', active: true },
      select: { id: true },
    });
    return new Set(rows.map((r) => r.id));
  }

  /** Upserts each given objective score in one transaction; others stay. */
  async saveObjectiveScores(
    assessmentId: string,
    membershipId: string,
    scores: { indicatorId: string; score: number; note?: string }[],
  ) {
    await this.prisma.$transaction(
      scores.map(({ indicatorId, score, note }) =>
        this.prisma.objectiveScore.upsert({
          where: {
            assessmentId_membershipId_indicatorId: { assessmentId, membershipId, indicatorId },
          },
          create: { assessmentId, membershipId, indicatorId, score, note: note || null },
          update: { score, note: note || null },
        }),
      ),
    );
  }

  createOneOnOne(data: Prisma.OneOnOneUncheckedCreateInput) {
    return this.prisma.oneOnOne.create({ data, select: ONE_ON_ONE_SELECT });
  }

  oneOnOnes(where: Prisma.OneOnOneWhereInput) {
    return this.prisma.oneOnOne.findMany({
      where,
      select: ONE_ON_ONE_SELECT,
      orderBy: { heldOn: 'desc' },
    });
  }

  async hasOneOnOne(assessmentId: string, membershipId: string): Promise<boolean> {
    return (await this.prisma.oneOnOne.count({ where: { assessmentId, membershipId } })) > 0;
  }

  /** Active indicators by sub-value, for the report score. */
  subValues() {
    return this.prisma.gdpfSubValue.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      select: {
        id: true,
        name: true,
        aspect: true,
        indicators: { where: { active: true }, select: { id: true, kind: true, weight: true } },
      },
    });
  }

  /** Every 360 score the person received in the assessment (only ever averaged, never shown one by one). */
  async ratingsOf(assessmentId: string, membershipId: string) {
    return this.prisma.rating.findMany({
      where: { assignment: { assessmentId, rateeMembershipId: membershipId } },
      select: { indicatorId: true, score: true },
    });
  }

  /** Publishing again replaces the numbers (decided by the user: publish any time). */
  publish(assessmentId: string, membershipId: string, scores: ReportScores) {
    const data = {
      scores: scores as unknown as Prisma.InputJsonValue,
      overall: scores.overall,
      publishedAt: new Date(),
    };
    return this.prisma.semesterReport.upsert({
      where: { assessmentId_membershipId: { assessmentId, membershipId } },
      create: { assessmentId, membershipId, ...data },
      update: data,
      select: REPORT_SELECT,
    });
  }

  findReport(assessmentId: string, membershipId: string) {
    return this.prisma.semesterReport.findUnique({
      where: { assessmentId_membershipId: { assessmentId, membershipId } },
      select: REPORT_SELECT,
    });
  }

  async reports(
    assessmentId: string,
    departmentId: string | null,
    page: { skip: number; take: number },
  ) {
    const where: Prisma.SemesterReportWhereInput = {
      assessmentId,
      ...(departmentId && { membership: { departmentId } }),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.semesterReport.findMany({
        where,
        select: REPORT_SELECT,
        orderBy: { membership: { user: { name: 'asc' } } },
        ...page,
      }),
      this.prisma.semesterReport.count({ where }),
    ]);
    return { data, total };
  }

  /** Who to email about their own report. */
  recipient(membershipId: string) {
    return this.prisma.membership.findUniqueOrThrow({
      where: { id: membershipId },
      select: { user: { select: { id: true, name: true, email: true } } },
    });
  }

  /** US-24.7: my published reports, newest first. */
  myReports(userId: string) {
    return this.prisma.semesterReport.findMany({
      where: { membership: { userId } },
      select: { ...REPORT_SELECT, membershipId: true, assessmentId: true },
      orderBy: { publishedAt: 'desc' },
    });
  }

  /** US-24.7: the 360 comments a person received; text only, so no comment can be traced to its rater. */
  async commentsFor(assessmentId: string, membershipId: string): Promise<string[]> {
    const rows = await this.prisma.rating.findMany({
      where: {
        assignment: { assessmentId, rateeMembershipId: membershipId },
        comment: { not: null },
      },
      select: { comment: true },
    });
    return rows.flatMap((r) => (r.comment ? [r.comment] : []));
  }

  /** US-24.8: everyone with a published report in the assessment, with what the ranking needs. */
  candidates(assessmentId: string) {
    return this.prisma.semesterReport.findMany({
      where: { assessmentId },
      select: { overall: true, membership: { select: PERSON } },
    });
  }

  /** US-24.8: confirming again replaces the winners of the assessment (decided by the user). */
  async confirm(
    assessmentId: string,
    winners: {
      category: AppreciationCategory;
      membershipId: string;
      rank: number;
      overall: number;
    }[],
  ) {
    await this.prisma.$transaction([
      this.prisma.appreciation.deleteMany({ where: { assessmentId } }),
      this.prisma.appreciation.createMany({ data: winners.map((w) => ({ ...w, assessmentId })) }),
    ]);
  }

  appreciations(assessmentId: string) {
    return this.prisma.appreciation.findMany({
      where: { assessmentId },
      orderBy: [{ category: 'asc' }, { rank: 'asc' }],
      select: {
        category: true,
        rank: true,
        overall: true,
        confirmedAt: true,
        membership: { select: PERSON },
        assessment: { select: { id: true, name: true } },
      },
    });
  }

  /** The assessment whose winners were confirmed last, for the home page. */
  async latestConfirmed(): Promise<string | null> {
    const row = await this.prisma.appreciation.findFirst({
      orderBy: { confirmedAt: 'desc' },
      select: { assessmentId: true },
    });
    return row?.assessmentId ?? null;
  }
}
