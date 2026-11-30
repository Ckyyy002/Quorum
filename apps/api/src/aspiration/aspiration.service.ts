import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { paginated, parseSort, skipTake } from '../common/pagination';
import { can } from '../policy/domain/policy';
import { PolicyService } from '../policy/policy.service';
import { EVIDENCE_FILES } from '../upload/domain/upload-rules';
import { UploadService } from '../upload/upload.service';
import { AspirationLimitStore } from './aspiration-limit.store';
import { AspirationResponded } from './aspiration.events';
import {
  AspirationRepository,
  AUTHOR_SELECT,
  PUBLIC_SELECT,
  SW_SELECT,
} from './aspiration.repository';
import { canMove, trackingCode } from './domain/aspiration';
import type {
  CreateAspirationDto,
  ListAspirationsQueryDto,
  RespondAspirationDto,
} from './dto/aspiration.dto';

/**
 * US-16: a Mahasiswa TC sends an aspiration (named or anonymous), Departemen SW responds to it, and everyone
 * sees it without its author.
 */
@Injectable()
export class AspirationService {
  constructor(
    private readonly aspirations: AspirationRepository,
    private readonly uploads: UploadService,
    private readonly policy: PolicyService,
    private readonly limit: AspirationLimitStore,
    private readonly events: EventEmitter2,
  ) {}

  /** US-16.1: 429 past 3 today; an anonymous aspiration and its file store no author at all. */
  async submit(userId: string, dto: CreateAspirationDto, file: Express.Multer.File | undefined) {
    if (this.limit.limitReached(userId)) {
      throw new HttpException(
        'You can send at most 3 aspirations a day; try again tomorrow',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const authorId = dto.anonymous ? null : userId;
    const stored = file
      ? await this.uploads.store(file, authorId, { kind: 'ASPIRATION', accept: EVIDENCE_FILES })
      : null;
    let created;
    try {
      created = await this.aspirations.create({
        authorId,
        trackingCode: trackingCode(),
        category: dto.category,
        title: dto.title,
        body: dto.body,
        fileId: stored?.id ?? null,
      });
    } catch (e) {
      // Without the row nothing points at the file any more, so it is removed instead of left on disk.
      await this.uploads.remove(stored?.id);
      throw e;
    }
    this.limit.record(userId);
    return created;
  }

  /** US-16.3: the public list; SW also sees hidden aspirations, authors and responders. */
  async list(userId: string, query: ListAspirationsQueryDto) {
    const sw = await this.isSw(userId);
    const orderBy = this.orderBy(query.sort);
    const filter = {
      category: query.category,
      status: query.status,
      q: query.q,
      includeHidden: sw,
    };
    const { data, total } = sw
      ? await this.aspirations.list(filter, skipTake(query), orderBy, SW_SELECT)
      : await this.aspirations.list(filter, skipTake(query), orderBy, PUBLIC_SELECT);
    return paginated(data, total, query);
  }

  /** US-16.3: counts per category and status, as `{ AKADEMIK: 3, … }`. */
  async stats() {
    const { byCategory, byStatus } = await this.aspirations.stats();
    return {
      byCategory: Object.fromEntries(byCategory.map((r) => [r.category, r._count._all])),
      byStatus: Object.fromEntries(byStatus.map((r) => [r.status, r._count._all])),
    };
  }

  /** US-16.4: my named aspirations; a hidden one is gone for its author too (decided by the user). */
  async mine(userId: string, query: ListAspirationsQueryDto) {
    const filter = {
      category: query.category,
      status: query.status,
      q: query.q,
      authorId: userId,
      includeHidden: false,
    };
    const { data, total } = await this.aspirations.list(
      filter,
      skipTake(query),
      this.orderBy(query.sort),
      AUTHOR_SELECT,
    );
    return paginated(data, total, query);
  }

  /** US-16.4: an anonymous author follows their aspiration with the code; unknown or hidden → 404. */
  async track(code: string) {
    const found = await this.aspirations.findByCode(code);
    if (!found) throw new NotFoundException('No aspiration has this tracking code');
    return found;
  }

  async detail(userId: string, id: string) {
    const found = (await this.isSw(userId))
      ? await this.aspirations.findById(id, SW_SELECT)
      : await this.aspirations.findVisible(id);
    if (!found) throw new NotFoundException('Aspiration not found');
    return found;
  }

  /** US-16.2: 404 unknown; 409 for a move the flow does not allow, or when someone else moved it first. */
  async respond(id: string, dto: RespondAspirationDto, responderId: string) {
    const state = await this.aspirations.findState(id);
    if (!state) throw new NotFoundException('Aspiration not found');
    if (!canMove(state.status, dto.status)) {
      throw new ConflictException(`A ${state.status} aspiration cannot move to ${dto.status}`);
    }
    const moved = await this.aspirations.respond(id, state.status, {
      status: dto.status,
      body: dto.body,
      responderId,
    });
    if (!moved) throw new ConflictException('The aspiration changed meanwhile; reload it');
    if (state.author) {
      const { id: authorId, name, email } = state.author;
      this.events.emit(
        AspirationResponded.event,
        new AspirationResponded(id, state.title, dto.status, dto.body, {
          userId: authorId,
          name,
          email,
        }),
      );
    }
    return this.aspirations.findById(id, SW_SELECT);
  }

  /** US-16.2: hide an inappropriate aspiration; 409 when it is hidden already. */
  async hide(id: string, reason: string) {
    if (!(await this.aspirations.findState(id)))
      throw new NotFoundException('Aspiration not found');
    if (!(await this.aspirations.hide(id, reason))) {
      throw new ConflictException('The aspiration is hidden already');
    }
    return this.aspirations.findById(id, SW_SELECT);
  }

  /** The attachment: SW, or the named author while the aspiration is visible. */
  async file(userId: string, id: string) {
    const state = await this.aspirations.findState(id);
    const sw = await this.isSw(userId);
    if (!state || (state.hiddenAt && !sw)) throw new NotFoundException('Aspiration not found');
    if (!sw && state.authorId !== userId) {
      throw new ForbiddenException('Only SW and the author can download the attachment');
    }
    return this.uploads.open(state.fileId);
  }

  private async isSw(userId: string): Promise<boolean> {
    return can(await this.policy.actorFor(userId), 'aspiration:manage');
  }

  /** Newest first unless `?sort=createdAt|updatedAt:asc|desc` asks otherwise (rule 10). */
  private orderBy(sort: string | undefined) {
    const orderBy = parseSort(sort, ['createdAt', 'updatedAt'] as const, { createdAt: 'desc' });
    if (!orderBy) throw new BadRequestException('sort must use createdAt or updatedAt');
    return orderBy;
  }
}
