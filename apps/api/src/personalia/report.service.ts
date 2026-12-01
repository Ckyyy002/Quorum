import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { attendanceByKey } from '../dashboard/domain/stats';
import { paginated, skipTake } from '../common/pagination';
import { wibDay, wibYmd } from '../common/wib';
import { can } from '../policy/domain/policy';
import { PolicyService } from '../policy/policy.service';
import { roleGroupOf } from '../policy/domain/role-group';
import { rankAppreciation } from './domain/appreciation';
import { lateCount, reportScores, taskPunctuality } from './domain/report';
import { ReportPublished } from './gdpf.events';
import type {
  CreateOneOnOneDto,
  ListReportsQueryDto,
  SaveObjectiveScoresDto,
} from './dto/gdpf.dto';
import { ReportRepository } from './report.repository';

/**
 * US-24.4–24.6: Personalia scores the objective indicators with Quorum's own data beside them, records 1-on-1s and
 * publishes each person's semester report. Individual 360 scores never leave this service.
 */
@Injectable()
export class ReportService {
  constructor(
    private readonly reports: ReportRepository,
    private readonly policy: PolicyService,
    private readonly events: EventEmitter2,
  ) {}

  /**
   * US-24.4: everything Personalia needs for one person: supporting data from the first day of the cabinet period
   * until the assessment opened (decided by the user), the objective scores, the 1-on-1s and the report.
   */
  async person(assessmentId: string, membershipId: string) {
    const { assessment, person } = await this.find(assessmentId, membershipId);
    // Period.startDate is a calendar date; read it as a WIB day like every other day in Quorum.
    const from = wibDay(assessment.period.startDate.toISOString().slice(0, 10));
    const until = assessment.opensAt;
    const [invitations, tasks, checklist, steps, objective, oneOnOnes, report] = await Promise.all([
      this.reports.invitations(membershipId, from, until),
      this.reports.tasks(membershipId, from),
      this.reports.checklist(membershipId, from),
      this.reports.documentSteps(person.user.id, from),
      this.reports.objectiveScores(assessmentId, membershipId),
      this.reports.oneOnOnes({ assessmentId, membershipId }),
      this.reports.findReport(assessmentId, membershipId),
    ]);
    return {
      person,
      evidence: {
        from,
        until,
        attendance: attendanceByKey(invitations).get(membershipId) ?? {
          invited: 0,
          present: 0,
          excused: 0,
          percent: null,
        },
        tasks: taskPunctuality(tasks, until),
        lateChecklistItems: lateCount(checklist, until),
        lateDocumentSteps: lateCount(steps, until),
      },
      objectiveScores: objective,
      oneOnOnes,
      report,
    };
  }

  /** US-24.4: 400 when an indicator is not an active objective one. */
  async saveObjectiveScores(
    assessmentId: string,
    membershipId: string,
    dto: SaveObjectiveScoresDto,
  ) {
    await this.find(assessmentId, membershipId);
    const ids = dto.scores.map((s) => s.indicatorId);
    const objective = await this.reports.activeObjectiveIds(ids);
    if (new Set(ids).size !== ids.length || ids.some((id) => !objective.has(id))) {
      throw new BadRequestException('Score each active objective indicator at most once');
    }
    await this.reports.saveObjectiveScores(assessmentId, membershipId, dto.scores);
    return this.reports.objectiveScores(assessmentId, membershipId);
  }

  /** US-24.5: the recording Personalia member is the PIC; 400 for a day in the future. */
  async addOneOnOne(
    userId: string,
    assessmentId: string,
    membershipId: string,
    dto: CreateOneOnOneDto,
  ) {
    await this.find(assessmentId, membershipId);
    const heldOn = wibDay(dto.heldOn);
    if (heldOn > wibDay(wibYmd(new Date()))) {
      throw new BadRequestException('A 1-on-1 is recorded after it was held');
    }
    // gdpf:manage needs a membership, so the recorder has one.
    const pic = (await this.policy.actorFor(userId)).membership?.id ?? '';
    return this.reports.createOneOnOne({
      ...dto,
      heldOn,
      assessmentId,
      membershipId,
      picMembershipId: pic,
    });
  }

  /** US-24.5: my own 1-on-1 notes (the only other readers are in Personalia). */
  async myOneOnOnes(userId: string) {
    return this.reports.oneOnOnes({ membership: { userId } });
  }

  /**
   * US-24.6: computes and stores the person's scores; 409 without a recorded 1-on-1. Publishing again
   * replaces the numbers (decided by the user: publish any time).
   */
  async publish(assessmentId: string, membershipId: string) {
    await this.find(assessmentId, membershipId);
    if (!(await this.reports.hasOneOnOne(assessmentId, membershipId))) {
      throw new ConflictException('Record a 1-on-1 before publishing the report');
    }
    const [subValues, ratings, objective] = await Promise.all([
      this.reports.subValues(),
      this.reports.ratingsOf(assessmentId, membershipId),
      this.reports.objectiveScores(assessmentId, membershipId),
    ]);
    const report = await this.reports.publish(
      assessmentId,
      membershipId,
      reportScores(subValues, ratings, objective),
    );
    const { user } = await this.reports.recipient(membershipId);
    this.events.emit(
      ReportPublished.event,
      new ReportPublished(report.assessment.name, {
        userId: user.id,
        name: user.name,
        email: user.email,
      }),
    );
    return report;
  }

  /**
   * US-24.7: my published reports with the 360 comments I received (sorted, so their order says nothing about who
   * wrote them) and my 1-on-1 notes of that assessment.
   */
  async myReports(userId: string) {
    const [reports, notes] = await Promise.all([
      this.reports.myReports(userId),
      this.reports.oneOnOnes({ membership: { userId } }),
    ]);
    return Promise.all(
      reports.map(async ({ membershipId, assessmentId, ...r }) => ({
        ...r,
        comments: (await this.reports.commentsFor(assessmentId, membershipId)).sort((a, b) =>
          a.localeCompare(b),
        ),
        oneOnOnes: notes.filter((n) => n.assessment.id === assessmentId),
      })),
    );
  }

  /** US-24.8: the ranking Personalia is about to confirm, computed from the published reports. */
  async ranking(assessmentId: string) {
    if (!(await this.reports.findAssessment(assessmentId))) {
      throw new NotFoundException('Assessment not found');
    }
    const candidates = await this.reports.candidates(assessmentId);
    const people = new Map(candidates.map((c) => [c.membership.id, c.membership]));
    const winners = rankAppreciation(
      candidates.map((c) => ({
        membershipId: c.membership.id,
        name: c.membership.user.name,
        position: c.membership.position,
        roleGroup: roleGroupOf(c.membership.position),
        departmentId: c.membership.departmentId,
        overall: c.overall,
      })),
    );
    return winners.map((w) => ({ ...w, membership: people.get(w.membershipId) }));
  }

  /** US-24.8: Personalia confirms the ranking; 409 when no published report could be ranked. */
  async confirm(assessmentId: string) {
    const winners = await this.ranking(assessmentId);
    if (winners.length === 0) throw new ConflictException('Publish reports before confirming');
    await this.reports.confirm(
      assessmentId,
      winners.map(({ category, membershipId, rank, overall }) => ({
        category,
        membershipId,
        rank,
        overall,
      })),
    );
    return this.reports.appreciations(assessmentId);
  }

  /** US-24.8: the last confirmed winners, for every functionary's home page (empty before any). */
  async latestAppreciation() {
    const assessmentId = await this.reports.latestConfirmed();
    return assessmentId ? this.reports.appreciations(assessmentId) : [];
  }

  /** US-24.6: every report for Personalia; a Kadep/Sekdep only their department's (guard: `gdpf:reports`). */
  async list(userId: string, assessmentId: string, query: ListReportsQueryDto) {
    if (!(await this.reports.findAssessment(assessmentId))) {
      throw new NotFoundException('Assessment not found');
    }
    const actor = await this.policy.actorFor(userId);
    const departmentId = can(actor, 'gdpf:manage')
      ? null
      : (actor.membership?.departmentId ?? null);
    if (!can(actor, 'gdpf:manage') && !departmentId) {
      throw new ForbiddenException('You cannot see these reports');
    }
    const { data, total } = await this.reports.reports(assessmentId, departmentId, skipTake(query));
    return paginated(data, total, query);
  }

  /** 404 for an unknown assessment or someone outside its period. */
  private async find(assessmentId: string, membershipId: string) {
    const assessment = await this.reports.findAssessment(assessmentId);
    if (!assessment) throw new NotFoundException('Assessment not found');
    const person = await this.reports.findPerson(assessment.periodId, membershipId);
    if (!person) throw new NotFoundException('Not a member of the assessed period');
    return { assessment, person };
  }
}
