import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { rangeProblem } from '../calendar/domain/calendar';
import { paginated, skipTake } from '../common/pagination';
import { isUniqueViolation } from '../common/prisma-errors';
import { daysBefore, wibDay } from '../common/wib';
import { can } from '../policy/domain/policy';
import { PolicyService } from '../policy/policy.service';
import { PHOTO_FILES } from '../upload/domain/upload-rules';
import { UploadService } from '../upload/upload.service';
import {
  documentationProblem,
  engagementProblem,
  publishProblem,
  scheduleProblem,
  waitingProblem,
} from './domain/publication';
import type {
  CreateDocumentationDto,
  CreatePublicationDto,
  EngagementDto,
  ListDocumentationQueryDto,
  PublicationCalendarQueryDto,
} from './dto/publication.dto';
import { DesignService } from './design.service';
import { PublicationPosted } from './design.events';
import { PublicationRepository } from './publication.repository';

/**
 * US-23.3, 23.4: the requester asks Biro Sosial Media to post an approved design; Sosial Media reschedules,
 * posts and records engagement. US-23.5: CMI and the proker's department upload documentation.
 */
@Injectable()
export class PublicationService {
  constructor(
    private readonly publications: PublicationRepository,
    private readonly designs: DesignService,
    private readonly uploads: UploadService,
    private readonly policy: PolicyService,
    private readonly events: EventEmitter2,
  ) {}

  /** US-23.3: 404 unknown design; 403 not its requester; 409 not approved or already live there; 400 past. */
  async create(userId: string, designRequestId: string, dto: CreatePublicationDto) {
    const design = await this.publications.findDesign(designRequestId);
    if (!design) throw new NotFoundException('Design request not found');
    const scheduledAt = new Date(dto.scheduledAt);
    const problem = publishProblem({
      isRequester: design.requesterId === userId,
      designStatus: design.status,
      scheduledAt,
      now: new Date(),
    });
    if (problem) throw new HttpException(problem.message, problem.status);
    try {
      return await this.publications.create({
        ...dto,
        scheduledAt,
        designRequestId,
        requesterId: userId,
      });
    } catch (e) {
      if (isUniqueViolation(e)) {
        throw new ConflictException(`This design is already scheduled on ${dto.platform}`);
      }
      throw e;
    }
  }

  /** A design's posts, for whoever may see the design (its detail answers 403/404). */
  async ofDesign(userId: string, designRequestId: string) {
    await this.designs.detail(userId, designRequestId);
    return this.publications.ofDesign(designRequestId);
  }

  /** US-23.4: the social media calendar; `to` is inclusive, at most 42 days. */
  async calendar(query: PublicationCalendarQueryDto) {
    const from = wibDay(query.from);
    const to = wibDay(query.to);
    const problem = rangeProblem(from, to);
    if (problem) throw new BadRequestException(problem);
    return this.publications.calendar(from, daysBefore(to, -1), query.platform);
  }

  /** Biro Sosial Media moves the slot of a post that still waits (409 otherwise, 400 in the past). */
  async reschedule(id: string, scheduledAt: string) {
    const at = new Date(scheduledAt);
    const late = scheduleProblem(at, new Date());
    if (late) throw new BadRequestException(late);
    await this.changeWaiting(id, { scheduledAt: at });
    return this.publications.findById(id);
  }

  /** US-23.4: the post went out; the requester gets the link by email. */
  async post(id: string, postLink: string) {
    const current = await this.changeWaiting(id, {
      status: 'POSTED',
      postLink,
      postedAt: new Date(),
    });
    this.events.emit(
      PublicationPosted.event,
      new PublicationPosted(
        current.designRequestId,
        current.designRequest.proker.name,
        current.platform,
        postLink,
        { ...current.requester, userId: current.requester.id },
      ),
    );
    return this.publications.findById(id);
  }

  /** The requester or Biro Sosial Media calls off a post that still waits. */
  async cancel(userId: string, id: string) {
    const current = await this.publications.findState(id);
    if (!current) throw new NotFoundException('Publication not found');
    if (
      current.requester.id !== userId &&
      !can(await this.policy.actorFor(userId), 'publication:process')
    ) {
      throw new ForbiddenException('Only the requester or Biro Sosial Media cancels the post');
    }
    await this.changeWaiting(id, { status: 'CANCELLED' });
    return this.publications.findById(id);
  }

  /** US-23.4: engagement of a posted design; may be updated as the numbers grow. */
  async engagement(id: string, dto: EngagementDto) {
    const current = await this.publications.findState(id);
    if (!current) throw new NotFoundException('Publication not found');
    const problem = engagementProblem(current.status);
    if (problem) throw new ConflictException(problem);
    await this.publications.change(id, 'POSTED', { ...dto });
    return this.publications.findById(id);
  }

  /** US-23.5: one photo (JPG/PNG ≤ 10 MB) or one video link; the guard checked the proker (404, 403). */
  async document(
    userId: string,
    prokerId: string,
    dto: CreateDocumentationDto,
    file: Express.Multer.File | undefined,
  ) {
    const requestProkerId = dto.designRequestId
      ? await this.publications.designProker(dto.designRequestId)
      : undefined;
    if (requestProkerId === null) throw new NotFoundException('Design request not found');
    const problem = documentationProblem({
      hasFile: !!file,
      hasVideoLink: !!dto.videoLink,
      requestProkerId,
      prokerId,
    });
    if (problem) throw new BadRequestException(problem);
    const stored = file
      ? await this.uploads.store(file, userId, { kind: 'DOCUMENTATION_PHOTO', accept: PHOTO_FILES })
      : null;
    try {
      return await this.publications.createDocumentation({
        ...dto,
        prokerId,
        uploadedById: userId,
        fileId: stored?.id ?? null,
      });
    } catch (e) {
      await this.uploads.remove(stored?.id);
      throw e;
    }
  }

  /** A proker's documentation, newest first (the guard checked `documentation:view`). */
  async documentation(prokerId: string, query: ListDocumentationQueryDto) {
    const { data, total } = await this.publications.documentation(
      prokerId,
      query.q,
      skipTake(query),
    );
    return paginated(data, total, query);
  }

  /** A documentation photo, for whoever may see the proker's documentation. */
  async photo(userId: string, id: string) {
    const found = await this.publications.findDocumentation(id);
    if (!found?.fileId) throw new NotFoundException('Photo not found');
    if (!(await this.policy.allows(userId, 'documentation:view', 'proker', found.prokerId))) {
      throw new ForbiddenException('You cannot see this documentation');
    }
    return this.uploads.open(found.fileId);
  }

  /** 404 unknown; 409 no longer waiting or changed meanwhile. Returns the state before the change. */
  private async changeWaiting(id: string, data: Parameters<PublicationRepository['change']>[2]) {
    const current = await this.publications.findState(id);
    if (!current) throw new NotFoundException('Publication not found');
    const problem = waitingProblem(current.status);
    if (problem) throw new ConflictException(problem);
    if (!(await this.publications.change(id, 'SCHEDULED', data))) {
      throw new ConflictException('The publication was changed meanwhile; reload it');
    }
    return current;
  }
}
