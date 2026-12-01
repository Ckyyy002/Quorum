import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { paginated, skipTake } from '../common/pagination';
import { isRecordNotFound, isUniqueViolation } from '../common/prisma-errors';
import { daysBefore, wibDay, wibYmd } from '../common/wib';
import { PolicyService } from '../policy/policy.service';
import {
  assessmentStatus,
  indicatorsLocked,
  planRaters,
  ratingProblem,
  windowProblem,
} from './domain/gdpf';
import type {
  CreateAssessmentDto,
  CreateAssignmentDto,
  CreateIndicatorDto,
  CreateSubValueDto,
  ListAssignmentsQueryDto,
  SaveRatingsDto,
  UpdateIndicatorDto,
  UpdateSubValueDto,
} from './dto/gdpf.dto';
import { AssessmentCreated } from './gdpf.events';
import { GdpfRepository } from './gdpf.repository';

/**
 * US-24.1–24.3: Biro Personalia keeps the GDPF indicators and opens semester assessments with planned raters;
 * every functionary fills the 360 ratings assigned to them while the assessment is open.
 */
@Injectable()
export class GdpfService {
  constructor(
    private readonly gdpf: GdpfRepository,
    private readonly policy: PolicyService,
    private readonly events: EventEmitter2,
  ) {}

  subValues() {
    return this.gdpf.subValues();
  }

  async createSubValue(dto: CreateSubValueDto) {
    await this.assertUnlocked();
    return this.unique(() => this.gdpf.createSubValue(dto), 'A sub-value with this name exists');
  }

  async updateSubValue(id: string, dto: UpdateSubValueDto) {
    await this.assertUnlocked();
    return this.unique(
      () => this.gdpf.updateSubValue(id, dto),
      'A sub-value with this name exists',
      'Sub-value not found',
    );
  }

  async createIndicator(dto: CreateIndicatorDto) {
    if (!(await this.gdpf.subValueExists(dto.subValueId))) {
      throw new NotFoundException('Sub-value not found');
    }
    await this.assertUnlocked();
    return this.gdpf.createIndicator(dto);
  }

  async updateIndicator(id: string, dto: UpdateIndicatorDto) {
    await this.assertUnlocked();
    return this.unique(() => this.gdpf.updateIndicator(id, dto), '', 'Indicator not found');
  }

  /**
   * US-24.2: 400 a window in the past or reversed; 409 another assessment has not closed yet, or the name is
   * taken. Plans the raters from the active structure and emails each of them.
   */
  async createAssessment(dto: CreateAssessmentDto) {
    const now = new Date();
    const opensAt = wibDay(dto.opensOn);
    const lastDay = wibDay(dto.lastDay);
    const problem = windowProblem(opensAt, lastDay, wibDay(wibYmd(now)));
    if (problem) throw new BadRequestException(problem);
    if ((await this.gdpf.notClosed(now)).length > 0) {
      throw new ConflictException('Close the running assessment before opening another');
    }
    // gdpf:manage needs a membership in the active period, so one exists.
    const periodId = await this.gdpf.activePeriodId();

    const plan = planRaters(await this.gdpf.activeMembers());
    // closesAt is exclusive: ratings are taken through the whole last WIB day.
    const closesAt = daysBefore(lastDay, -1);
    const { assessment, raters } = await this.unique(
      () => this.gdpf.createAssessment({ name: dto.name, periodId, opensAt, closesAt }, plan),
      'An assessment with this name exists',
    );
    this.events.emit(
      AssessmentCreated.event,
      new AssessmentCreated(
        assessment.name,
        opensAt,
        closesAt,
        raters.map((r) => ({
          userId: r.user.id,
          name: r.user.name,
          email: r.user.email,
          count: r._count.ratingsGiven,
        })),
      ),
    );
    return { ...assessment, status: assessmentStatus(assessment, now), assignments: plan.length };
  }

  async assessments() {
    const now = new Date();
    return (await this.gdpf.assessments()).map(({ _count, ...a }) => ({
      ...a,
      status: assessmentStatus(a, now),
      assignments: _count.assignments,
    }));
  }

  /**
   * Personalia's view of who rates whom. A Personalia member who is rated themselves does not see their own
   * raters (US-24.3: the rater is never shown to the person rated).
   */
  async assignments(userId: string, assessmentId: string, query: ListAssignmentsQueryDto) {
    if (!(await this.gdpf.findAssessment(assessmentId))) {
      throw new NotFoundException('Assessment not found');
    }
    const me = (await this.policy.actorFor(userId)).membership?.id;
    const { data, total } = await this.gdpf.assignments(assessmentId, query, skipTake(query));
    return paginated(
      data.map(({ _count, ...a }) => ({
        ...a,
        rater: a.ratee.id === me ? null : a.rater,
        rated: _count.ratings > 0,
      })),
      total,
      query,
    );
  }

  members(q: string | undefined) {
    return this.gdpf.members(q);
  }

  /** US-24.2: Personalia adds a rater. 400 self or not an active member; 409 closed or already assigned. */
  async addAssignment(assessmentId: string, dto: CreateAssignmentDto) {
    const assessment = await this.gdpf.findAssessment(assessmentId);
    if (!assessment) throw new NotFoundException('Assessment not found');
    if (assessmentStatus(assessment, new Date()) === 'CLOSED') {
      throw new ConflictException('The assessment is closed');
    }
    if (dto.raterMembershipId === dto.rateeMembershipId) {
      throw new BadRequestException('Nobody rates themselves');
    }
    const ids = [dto.raterMembershipId, dto.rateeMembershipId];
    if (!(await this.gdpf.bothActive(assessment.periodId, ids))) {
      throw new BadRequestException('Both people must be active members of the assessed period');
    }
    const { _count, ...created } = await this.unique(
      () => this.gdpf.createAssignment({ ...dto, assessmentId }),
      'This rater already rates this person',
    );
    return { ...created, rated: _count.ratings > 0 };
  }

  /** US-24.2: Personalia removes a rater who has not answered yet (409 once rated or closed). */
  async removeAssignment(id: string) {
    const found = await this.gdpf.findAssignment(id);
    if (!found) throw new NotFoundException('Assignment not found');
    if (assessmentStatus(found.assessment, new Date()) === 'CLOSED') {
      throw new ConflictException('The assessment is closed');
    }
    if (found._count.ratings > 0 || !(await this.gdpf.deleteUnrated(id))) {
      throw new ConflictException('This rater has already answered');
    }
  }

  /** US-24.3: the people I rate in assessments that have not closed, with my answers so far. */
  async mine(userId: string) {
    // gdpf:rate already required a membership.
    const membershipId = (await this.policy.actorFor(userId)).membership?.id ?? '';
    const now = new Date();
    return (await this.gdpf.mine(membershipId, now)).map((a) => ({
      ...a,
      assessment: { ...a.assessment, status: assessmentStatus(a.assessment, now) },
    }));
  }

  /** US-24.3: 404 unknown; 403 not my assignment; 409 outside the window; 400 not every 360 indicator once. */
  async saveRatings(userId: string, id: string, dto: SaveRatingsDto) {
    const found = await this.gdpf.findAssignment(id);
    if (!found) throw new NotFoundException('Assignment not found');
    const membershipId = (await this.policy.actorFor(userId)).membership?.id;
    const problem = ratingProblem({
      isRater: found.raterMembershipId === membershipId,
      status: assessmentStatus(found.assessment, new Date()),
      indicatorIds: dto.ratings.map((r) => r.indicatorId),
      subjectiveIds: await this.gdpf.activeSubjectiveIds(),
    });
    if (problem) throw new HttpException(problem.message, problem.status);
    await this.gdpf.saveRatings(id, dto.ratings);
    return { saved: dto.ratings.length };
  }

  private async assertUnlocked() {
    const now = new Date();
    if (indicatorsLocked(await this.gdpf.notClosed(now), now)) {
      throw new ConflictException('Indicators are locked while an assessment is open');
    }
  }

  /** Maps Prisma's unique violation to 409 and a missing row (P2025) to 404. */
  private async unique<T>(
    write: () => Promise<T>,
    duplicate: string,
    missing?: string,
  ): Promise<T> {
    try {
      return await write();
    } catch (e) {
      if (isUniqueViolation(e)) throw new ConflictException(duplicate);
      if (missing && isRecordNotFound(e)) throw new NotFoundException(missing);
      throw e;
    }
  }
}
