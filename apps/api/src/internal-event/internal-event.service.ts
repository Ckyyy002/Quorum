import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { paginated, skipTake, type PaginationQueryDto } from '../common/pagination';
import { EARLY_MS, newQrSecret, signToken, verifyToken } from '../meeting/domain/attendance-rules';
import { can } from '../policy/domain/policy';
import { PolicyService } from '../policy/policy.service';
import { IMAGE_FILES } from '../upload/domain/upload-rules';
import { UploadService } from '../upload/upload.service';
import {
  attendanceRecap,
  cancelProblem,
  inAudience,
  openAttendanceProblem,
  quotaProblem,
  scheduleProblem,
} from './domain/internal-event';
import type {
  CreateInternalEventDto,
  ListInternalEventsQueryDto,
  UpdateInternalEventDto,
} from './dto/internal-event.dto';
import { InternalEventRepository, type EventRow } from './internal-event.repository';

/** What every response carries instead of the raw count: seats taken and left. */
function view({ _count, ...e }: EventRow) {
  const registered = _count.registrations;
  return {
    ...e,
    registered,
    seatsLeft: e.quota === null ? null : Math.max(e.quota - registered, 0),
  };
}

/**
 * US-20: IA drafts internal events, the Kadep/Sekdep IA publishes them, Mahasiswa TC in the audience
 * register, and IA runs the QR attendance. Drafts exist only for IA (404 for everyone else).
 */
@Injectable()
export class InternalEventService {
  constructor(
    private readonly events: InternalEventRepository,
    private readonly uploads: UploadService,
    private readonly policy: PolicyService,
  ) {}

  async create(userId: string, dto: CreateInternalEventDto, poster?: Express.Multer.File) {
    const schedule = {
      startsAt: new Date(dto.startsAt),
      endsAt: new Date(dto.endsAt),
      registrationDeadline: new Date(dto.registrationDeadline),
    };
    this.checkSchedule(schedule);
    const stored = await this.storePoster(poster, userId);
    try {
      return view(
        await this.events.create({
          ...dto,
          ...schedule,
          quota: dto.quota ?? null,
          posterFileId: stored?.id ?? null,
          qrSecret: newQrSecret(),
          createdById: userId,
          updatedById: userId,
        }),
      );
    } catch (e) {
      await this.uploads.remove(stored?.id);
      throw e;
    }
  }

  /** US-20.1: the merged schedule is checked as a whole; the quota may not drop below those registered. */
  async update(
    id: string,
    userId: string,
    dto: UpdateInternalEventDto,
    poster?: Express.Multer.File,
  ) {
    const current = await this.mustFind(id);
    const schedule = {
      startsAt: dto.startsAt ? new Date(dto.startsAt) : current.startsAt,
      endsAt: dto.endsAt ? new Date(dto.endsAt) : current.endsAt,
      registrationDeadline: dto.registrationDeadline
        ? new Date(dto.registrationDeadline)
        : current.registrationDeadline,
    };
    if (dto.startsAt || dto.endsAt || dto.registrationDeadline) this.checkSchedule(schedule);
    if (dto.quota !== undefined) {
      const problem = quotaProblem(dto.quota, current._count.registrations);
      if (problem) throw new ConflictException(problem);
    }
    const stored = await this.storePoster(poster, userId);
    const updated = await this.events.update(id, {
      ...dto,
      ...schedule,
      ...(stored && { posterFileId: stored.id }),
      updatedById: userId,
    });
    if (stored) await this.uploads.remove(current.posterFileId);
    return view(updated);
  }

  /** US-20.1: 409 when it is published already. */
  async publish(id: string, userId: string) {
    await this.mustFind(id);
    if (!(await this.events.publish(id, userId))) {
      throw new ConflictException('The event is published already');
    }
    return this.detail(userId, id);
  }

  /** Upcoming events soonest first; `past=true` latest first. IA also sees drafts. */
  async list(userId: string, query: ListInternalEventsQueryDto, now = new Date()) {
    const past = query.past ?? false;
    const { data, total } = await this.events.list(
      {
        includeDrafts: await this.isIa(userId),
        endsAt: past ? { lte: now } : { gt: now },
        q: query.q,
      },
      skipTake(query),
      { startsAt: past ? 'desc' : 'asc' },
    );
    return paginated(data.map(view), total, query);
  }

  /** The event plus my registration and whether I may register (the web uses it to show the button). */
  async detail(userId: string, id: string) {
    const actor = await this.policy.actorFor(userId);
    const found = await this.events.findById(id);
    if (!found || (found.status === 'DRAFT' && !can(actor, 'internal-event:manage'))) {
      throw new NotFoundException('Event not found');
    }
    return {
      ...view(found),
      inAudience: inAudience(found.audience, actor.membership !== null),
      myRegistration: await this.events.findRegistration(id, userId),
    };
  }

  async poster(id: string) {
    return this.uploads.open((await this.events.findState(id))?.posterFileId);
  }

  /**
   * US-20.2: 404 unknown or draft; 403 outside the audience; 409 closed, full or registered already (the last
   * two are decided inside the repository's locking transaction).
   */
  async register(userId: string, id: string) {
    const actor = await this.policy.actorFor(userId);
    const event = await this.events.findState(id);
    if (!event || event.status === 'DRAFT') throw new NotFoundException('Event not found');
    if (!inAudience(event.audience, actor.membership !== null)) {
      throw new ForbiddenException('This event is for functionaries only');
    }
    const result = await this.events.register(id, userId, new Date());
    if (!result.ok) throw new ConflictException(result.problem);
    return this.detail(userId, id);
  }

  /** US-20.2: 404 when not registered, 409 after the deadline. */
  async cancel(userId: string, id: string) {
    const event = await this.events.findState(id);
    if (!event || !(await this.events.findRegistration(id, userId))) {
      throw new NotFoundException('Registration not found');
    }
    const problem = cancelProblem(event.registrationDeadline, new Date());
    if (problem) throw new ConflictException(problem);
    await this.events.cancel(id, userId);
    return this.detail(userId, id);
  }

  async registrations(id: string, query: PaginationQueryDto) {
    await this.mustFind(id);
    const { data, total } = await this.events.registrations(id, skipTake(query));
    return paginated(data, total, query);
  }

  /** US-20.3: a new secret on every opening, so tokens from before a close never work again. */
  async openAttendance(id: string) {
    const event = await this.mustFind(id);
    const problem = openAttendanceProblem(event, new Date(), EARLY_MS);
    if (problem) throw new ConflictException(problem);
    await this.events.update(id, { attendanceOpen: true, qrSecret: newQrSecret() });
    return { attendanceOpen: true };
  }

  async closeAttendance(id: string) {
    await this.mustFind(id);
    await this.events.update(id, { attendanceOpen: false });
    return { attendanceOpen: false };
  }

  /** The IA screen asks for a new token before the current one expires (same 60 s rule as meetings). */
  async token(id: string) {
    const event = await this.mustFind(id);
    if (!event.attendanceOpen) throw new ConflictException('Attendance is not open');
    return signToken(event.qrSecret, id, new Date());
  }

  /** US-20.3: 400 closed or bad token, 403 not registered, 409 checked in already. */
  async checkIn(userId: string, id: string, token: string) {
    const event = await this.events.findState(id);
    if (!event || event.status === 'DRAFT') throw new NotFoundException('Event not found');
    if (!event.attendanceOpen) throw new BadRequestException('Attendance is not open');
    const check = verifyToken(event.qrSecret, id, token, new Date());
    if (check !== 'ok') {
      throw new BadRequestException(
        check === 'expired' ? 'The QR code expired; scan the new one' : 'Invalid QR code',
      );
    }
    if (!(await this.events.findRegistration(id, userId))) {
      throw new ForbiddenException('Only registered people can check in');
    }
    if (!(await this.events.markAttended(id, userId))) {
      throw new ConflictException('Attendance is already recorded');
    }
    return { eventId: id, attended: true };
  }

  /** US-20.3: registered vs attended per department and per batch. */
  async recap(id: string) {
    await this.mustFind(id);
    return attendanceRecap(await this.events.recapRows(id));
  }

  private async mustFind(id: string) {
    const event = await this.events.findState(id);
    if (!event) throw new NotFoundException('Event not found');
    return event;
  }

  private checkSchedule(s: { startsAt: Date; endsAt: Date; registrationDeadline: Date }) {
    const problem = scheduleProblem(s, new Date());
    if (problem) throw new BadRequestException(problem);
  }

  private storePoster(file: Express.Multer.File | undefined, userId: string) {
    return file
      ? this.uploads.store(file, userId, { kind: 'POSTER', accept: IMAGE_FILES })
      : Promise.resolve(null);
  }

  private async isIa(userId: string): Promise<boolean> {
    return can(await this.policy.actorFor(userId), 'internal-event:manage');
  }
}
