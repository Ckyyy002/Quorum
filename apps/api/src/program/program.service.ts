import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { paginated, skipTake, type PaginationQueryDto } from '../common/pagination';
import { EARLY_MS, newQrSecret, signToken, verifyToken } from '../meeting/domain/attendance-rules';
import { can } from '../policy/domain/policy';
import { PolicyService } from '../policy/policy.service';
import {
  attendanceRunning,
  batchProblem,
  cancelProblem,
  decideProblem,
  openAttendanceProblem,
  passStatus,
  quotaProblem,
  sessionProblem,
  windowProblem,
} from './domain/program';
import type {
  CreateProgramDto,
  CreateSessionDto,
  DecisionDto,
  ListProgramsQueryDto,
  UpdateProgramDto,
  UpdateSessionDto,
} from './dto/program.dto';
import { ProgramRegistered, ProgramRegistrationDecided } from './program.events';
import { ProgramRepository } from './program.repository';

/**
 * US-15: SRD drafts programs with sessions, the Kadep/Sekdep SRD publishes and closes them, Mahasiswa TC of the
 * target batches register, and SRD runs selection and the QR attendance. Drafts exist only for SRD (404 otherwise).
 */
@Injectable()
export class ProgramService {
  constructor(
    private readonly programs: ProgramRepository,
    private readonly policy: PolicyService,
    private readonly events: EventEmitter2,
  ) {}

  async create(userId: string, dto: CreateProgramDto) {
    const window = this.window(dto.registrationOpensAt, dto.registrationClosesAt);
    return this.programs.create({
      ...dto,
      ...window,
      targetBatches: dto.targetBatches ?? [],
      quota: dto.quota ?? null,
      createdById: userId,
      updatedById: userId,
    });
  }

  /** US-15.1: a closed program is final (409); the quota may not drop below the seats taken (409). */
  async update(id: string, userId: string, dto: UpdateProgramDto) {
    const current = await this.mustFind(id);
    if (current.status === 'CLOSED') throw new ConflictException('A closed program is final');
    const window =
      dto.registrationOpensAt || dto.registrationClosesAt
        ? this.window(
            dto.registrationOpensAt ?? current.registrationOpensAt.toISOString(),
            dto.registrationClosesAt ?? current.registrationClosesAt.toISOString(),
          )
        : {};
    if (dto.quota !== undefined) {
      const problem = quotaProblem(dto.quota, current.taken);
      if (problem) throw new ConflictException(problem);
    }
    return this.programs.update(id, { ...dto, ...window, updatedById: userId });
  }

  async publish(id: string, userId: string) {
    await this.mustFind(id);
    if (!(await this.programs.move(id, 'DRAFT', 'PUBLISHED', userId))) {
      throw new ConflictException('Only a draft can be published');
    }
    return this.detail(userId, id);
  }

  /** US-15.1: closing ends registration and attendance for good; the program stays readable. */
  async close(id: string, userId: string) {
    await this.mustFind(id);
    if (!(await this.programs.move(id, 'PUBLISHED', 'CLOSED', userId))) {
      throw new ConflictException('Only a published program can be closed');
    }
    return this.detail(userId, id);
  }

  /** US-15.1: 409 once somebody registered ("can only be closed"). */
  async remove(id: string) {
    await this.mustFind(id);
    const result = await this.programs.delete(id);
    if (!result.ok) throw new ConflictException(result.problem);
  }

  async list(userId: string, query: ListProgramsQueryDto) {
    const { data, total } = await this.programs.list(
      { includeDrafts: await this.isSrd(userId), status: query.status, q: query.q },
      skipTake(query),
    );
    return paginated(data, total, query);
  }

  /** The program plus what the web needs for the register button: my registration and my batch fit. */
  async detail(userId: string, id: string) {
    const actor = await this.policy.actorFor(userId);
    const found = await this.programs.findById(id);
    if (!found || (found.status === 'DRAFT' && !can(actor, 'program:manage'))) {
      throw new NotFoundException('Program not found');
    }
    const state = await this.programs.findState(id);
    return {
      ...found,
      taken: state?.taken ?? 0,
      inTargetBatch: !batchProblem(found.targetBatches, await this.programs.batchOf(userId)),
      myRegistration: await this.programs.findRegistration(id, userId),
    };
  }

  /** US-15.1: sessions are added until the program is closed. */
  async addSession(programId: string, dto: CreateSessionDto) {
    const program = await this.mustFind(programId);
    if (program.status === 'CLOSED') throw new ConflictException('A closed program is final');
    const startsAt = new Date(dto.startsAt);
    const endsAt = new Date(dto.endsAt);
    this.check(sessionProblem(startsAt, endsAt, new Date()));
    return this.programs.createSession({
      ...dto,
      startsAt,
      endsAt,
      programId,
      qrSecret: newQrSecret(),
    });
  }

  async updateSession(id: string, dto: UpdateSessionDto) {
    const current = await this.mustFindSession(id);
    if (current.program.status === 'CLOSED') {
      throw new ConflictException('A closed program is final');
    }
    const startsAt = dto.startsAt ? new Date(dto.startsAt) : current.startsAt;
    const endsAt = dto.endsAt ? new Date(dto.endsAt) : current.endsAt;
    if (dto.startsAt || dto.endsAt) this.check(sessionProblem(startsAt, endsAt, new Date()));
    return this.programs.updateSession(id, { ...dto, startsAt, endsAt });
  }

  /**
   * US-15.2: 404 unknown or draft; 403 outside the target batches; 409 window, quota or registered already
   * (decided inside the repository's locking transaction). A selective program starts at PENDING.
   */
  async register(userId: string, id: string) {
    const program = await this.programs.findState(id);
    if (!program || program.status === 'DRAFT') throw new NotFoundException('Program not found');
    const outside = batchProblem(program.targetBatches, await this.programs.batchOf(userId));
    if (outside) throw new ForbiddenException(outside);
    const status = program.selective ? 'PENDING' : 'ACCEPTED';
    const result = await this.programs.register(id, userId, status, new Date());
    if (!result.ok) throw new ConflictException(result.problem);
    const detail = await this.detail(userId, id);
    const me = await this.programs.contactOf(userId);
    this.events.emit(
      ProgramRegistered.event,
      new ProgramRegistered(id, detail.name, status, { userId, name: me.name, email: me.email }),
    );
    return detail;
  }

  /** US-15.2: 404 when not registered, 409 once the window has closed. */
  async cancel(userId: string, id: string) {
    const program = await this.programs.findState(id);
    if (!program || !(await this.programs.findRegistration(id, userId))) {
      throw new NotFoundException('Registration not found');
    }
    this.conflict(cancelProblem(program.registrationClosesAt, new Date()));
    await this.programs.cancel(id, userId);
    return this.detail(userId, id);
  }

  /** US-15.3: every registration with its attendance and pass status, for SRD. */
  async registrations(id: string, query: PaginationQueryDto) {
    const program = await this.mustFind(id);
    const ends = await this.programs.sessionEnds(id);
    const now = new Date();
    const { data, total } = await this.programs.registrations(id, skipTake(query));
    return paginated(
      data.map(({ _count, ...r }) => ({
        ...r,
        pass: passStatus(_count.attendances, ends, program.passThreshold, now),
      })),
      total,
      query,
    );
  }

  /** US-15.3: accept or reject a PENDING registration of a selective program; the participant is emailed. */
  async decide(id: string, dto: DecisionDto) {
    const r = await this.programs.findRegistrationState(id);
    if (!r) throw new NotFoundException('Registration not found');
    this.conflict(decideProblem(r.program.selective, r.status));
    if (!(await this.programs.decide(id, dto.status))) {
      throw new ConflictException('This registration is decided already');
    }
    this.events.emit(
      ProgramRegistrationDecided.event,
      new ProgramRegistrationDecided(r.programId, r.program.name, dto.status, {
        userId: r.user.id,
        name: r.user.name,
        email: r.user.email,
      }),
    );
    return { id, status: dto.status };
  }

  /** US-15.4: my sessions with attendance, my %, and my pass status; 404 when I am not registered. */
  async mine(userId: string, id: string) {
    const program = await this.detail(userId, id);
    const registration = program.myRegistration;
    if (!registration) throw new NotFoundException('Registration not found');
    const attendedIds = new Set(registration.attendances.map((a) => a.sessionId));
    return {
      registration: { id: registration.id, status: registration.status },
      sessions: program.sessions.map((s) => ({
        id: s.id,
        title: s.title,
        startsAt: s.startsAt,
        endsAt: s.endsAt,
        place: s.place,
        attended: attendedIds.has(s.id),
      })),
      pass: passStatus(
        attendedIds.size,
        program.sessions.map((s) => s.endsAt),
        program.passThreshold,
        new Date(),
      ),
    };
  }

  /** US-15.3: a new secret on every opening, so tokens from before a close never work again. */
  async openAttendance(sessionId: string) {
    const s = await this.mustFindSession(sessionId);
    this.conflict(openAttendanceProblem(s.program.status, s.startsAt, new Date(), EARLY_MS));
    await this.programs.updateSession(sessionId, { attendanceOpen: true, qrSecret: newQrSecret() });
    return { attendanceOpen: true };
  }

  async closeAttendance(sessionId: string) {
    await this.mustFindSession(sessionId);
    await this.programs.updateSession(sessionId, { attendanceOpen: false });
    return { attendanceOpen: false };
  }

  async token(sessionId: string) {
    const s = await this.mustFindSession(sessionId);
    if (!attendanceRunning(s.program.status, s.attendanceOpen)) {
      throw new ConflictException('Attendance is not open');
    }
    return signToken(s.qrSecret, sessionId, new Date());
  }

  /** US-15.3: 400 closed or bad token, 403 not an accepted participant, 409 checked in already. */
  async checkIn(userId: string, sessionId: string, token: string) {
    const s = await this.mustFindSession(sessionId);
    if (!attendanceRunning(s.program.status, s.attendanceOpen)) {
      throw new BadRequestException('Attendance is not open');
    }
    const check = verifyToken(s.qrSecret, sessionId, token, new Date());
    if (check !== 'ok') {
      throw new BadRequestException(
        check === 'expired' ? 'The QR code expired; scan the new one' : 'Invalid QR code',
      );
    }
    const registration = await this.programs.findRegistration(s.programId, userId);
    if (registration?.status !== 'ACCEPTED') {
      throw new ForbiddenException('Only accepted participants can check in');
    }
    if (!(await this.programs.markAttended(sessionId, registration.id))) {
      throw new ConflictException('Attendance is already recorded');
    }
    return { sessionId, programId: s.programId, attended: true };
  }

  private async mustFind(id: string) {
    const program = await this.programs.findState(id);
    if (!program) throw new NotFoundException('Program not found');
    return program;
  }

  private async mustFindSession(id: string) {
    const session = await this.programs.findSessionState(id);
    if (!session) throw new NotFoundException('Session not found');
    return session;
  }

  private window(opens: string, closes: string) {
    const registrationOpensAt = new Date(opens);
    const registrationClosesAt = new Date(closes);
    this.check(windowProblem(registrationOpensAt, registrationClosesAt));
    return { registrationOpensAt, registrationClosesAt };
  }

  private check(problem: string | null) {
    if (problem) throw new BadRequestException(problem);
  }

  private conflict(problem: string | null) {
    if (problem) throw new ConflictException(problem);
  }

  private async isSrd(userId: string): Promise<boolean> {
    return can(await this.policy.actorFor(userId), 'program:manage');
  }
}
