import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { paginated, skipTake } from '../common/pagination';
import { wibDay } from '../common/wib';
import { IMAGE_FILES } from '../upload/domain/upload-rules';
import { UploadService } from '../upload/upload.service';
import { CommunityRepository } from './community.repository';
import { eventPhase, phaseRange, scheduleProblem } from './domain/community';
import type {
  CreateCommunityDto,
  CreateCommunityEventDto,
  ListCommunitiesQueryDto,
  ListCommunityEventsQueryDto,
  UpdateCommunityDto,
  UpdateCommunityEventDto,
} from './dto/community.dto';

const DAY_MS = 24 * 60 * 60 * 1000;
const NAME_TAKEN = 'Another community already has this name';

/** US-18: Departemen STI keeps the communities and posts their events; every Mahasiswa TC browses them. */
@Injectable()
export class CommunityService {
  constructor(
    private readonly communities: CommunityRepository,
    private readonly uploads: UploadService,
  ) {}

  /** US-18.1: 409 for a name another community already has. */
  async createCommunity(userId: string, dto: CreateCommunityDto, logo?: Express.Multer.File) {
    const stored = await this.storeImage(logo, userId, 'LOGO');
    const created = await this.communities
      .createCommunity({
        ...dto,
        logoFileId: stored?.id ?? null,
        createdById: userId,
        updatedById: userId,
      })
      .catch(async (e: unknown) => {
        await this.uploads.remove(stored?.id);
        throw e;
      });
    if (!created) {
      await this.uploads.remove(stored?.id);
      throw new ConflictException(NAME_TAKEN);
    }
    return created;
  }

  /** US-18.1: any field and a new logo (the old one is deleted); an archived community stays editable. */
  async updateCommunity(
    id: string,
    userId: string,
    dto: UpdateCommunityDto,
    logo?: Express.Multer.File,
  ) {
    const current = await this.communities.findCommunityState(id);
    if (!current) throw new NotFoundException('Community not found');
    const stored = await this.storeImage(logo, userId, 'LOGO');
    const updated = await this.communities.updateCommunity(id, {
      ...dto,
      ...(stored && { logoFileId: stored.id }),
      updatedById: userId,
    });
    if (!updated) {
      await this.uploads.remove(stored?.id);
      throw new ConflictException(NAME_TAKEN);
    }
    if (stored) await this.uploads.remove(current.logoFileId);
    return updated;
  }

  async archiveCommunity(id: string, userId: string) {
    if (!(await this.communities.findCommunityState(id))) {
      throw new NotFoundException('Community not found');
    }
    if (!(await this.communities.archiveCommunity(id, userId))) {
      throw new ConflictException('The community is archived already');
    }
    return this.community(id);
  }

  async listCommunities(query: ListCommunitiesQueryDto) {
    const { data, total } = await this.communities.listCommunities(
      { kind: query.kind, q: query.q, archived: query.archived ?? false },
      skipTake(query),
    );
    return paginated(data, total, query);
  }

  async community(id: string) {
    const found = await this.communities.findCommunity(id);
    if (!found) throw new NotFoundException('Community not found');
    return found;
  }

  async logo(id: string) {
    return this.uploads.open((await this.communities.findCommunityState(id))?.logoFileId);
  }

  /** US-18.2: 404 unknown community, 409 archived one, 400 for a schedule `scheduleProblem` refuses. */
  async createEvent(userId: string, dto: CreateCommunityEventDto, poster?: Express.Multer.File) {
    const community = await this.communities.findCommunityState(dto.communityId);
    if (!community) throw new NotFoundException('Community not found');
    if (community.archivedAt) {
      throw new ConflictException('An archived community cannot post new events');
    }
    const startsAt = new Date(dto.startsAt);
    const endsAt = new Date(dto.endsAt);
    this.checkSchedule(startsAt, endsAt);
    const stored = await this.storeImage(poster, userId, 'POSTER');
    try {
      return withPhase(
        await this.communities.createEvent({
          ...dto,
          startsAt,
          endsAt,
          signupLink: dto.signupLink ?? null,
          posterFileId: stored?.id ?? null,
          createdById: userId,
          updatedById: userId,
        }),
      );
    } catch (e) {
      await this.uploads.remove(stored?.id);
      throw e;
    }
  }

  /** US-18.2: the new schedule is checked as a whole (a moved start against the stored end, and so on). */
  async updateEvent(
    id: string,
    userId: string,
    dto: UpdateCommunityEventDto,
    poster?: Express.Multer.File,
  ) {
    const current = await this.communities.findEventState(id);
    if (!current) throw new NotFoundException('Event not found');
    const startsAt = dto.startsAt ? new Date(dto.startsAt) : current.startsAt;
    const endsAt = dto.endsAt ? new Date(dto.endsAt) : current.endsAt;
    if (dto.startsAt || dto.endsAt) this.checkSchedule(startsAt, endsAt);
    const stored = await this.storeImage(poster, userId, 'POSTER');
    const updated = await this.communities.updateEvent(id, {
      ...dto,
      startsAt,
      endsAt,
      ...(stored && { posterFileId: stored.id }),
      updatedById: userId,
    });
    if (stored) await this.uploads.remove(current.posterFileId);
    return withPhase(updated);
  }

  /**
   * US-18.3: upcoming events soonest first; `past=true` is the archive, latest first. `from`/`to` are WIB days
   * on the start, both inclusive.
   */
  async listEvents(query: ListCommunityEventsQueryDto, now = new Date()) {
    const past = query.past ?? false;
    const startsAt =
      query.from || query.to
        ? {
            gte: query.from ? wibDay(query.from) : undefined,
            lt: query.to ? new Date(wibDay(query.to).getTime() + DAY_MS) : undefined,
          }
        : undefined;
    const { data, total } = await this.communities.listEvents(
      {
        communityId: query.communityId,
        kind: query.kind,
        endsAt: phaseRange(past ? 'PAST' : 'UPCOMING', now),
        startsAt,
        q: query.q,
      },
      skipTake(query),
      { startsAt: past ? 'desc' : 'asc' },
    );
    return paginated(
      data.map((e) => withPhase(e, now)),
      total,
      query,
    );
  }

  async event(id: string) {
    const found = await this.communities.findEvent(id);
    if (!found) throw new NotFoundException('Event not found');
    return withPhase(found);
  }

  async poster(id: string) {
    return this.uploads.open((await this.communities.findEventState(id))?.posterFileId);
  }

  private checkSchedule(startsAt: Date, endsAt: Date) {
    const problem = scheduleProblem(startsAt, endsAt, new Date());
    if (problem) throw new BadRequestException(problem);
  }

  private storeImage(
    file: Express.Multer.File | undefined,
    userId: string,
    kind: 'LOGO' | 'POSTER',
  ) {
    return file
      ? this.uploads.store(file, userId, { kind, accept: IMAGE_FILES })
      : Promise.resolve(null);
  }
}

/** Every event response carries its derived phase (US-18.3). */
const withPhase = <T extends { endsAt: Date }>(e: T, now = new Date()) => ({
  ...e,
  phase: eventPhase(e.endsAt, now),
});
