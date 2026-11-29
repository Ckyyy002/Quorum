import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { paginated, parseSort, skipTake } from '../common/pagination';
import {
  batchYearProblem,
  decide,
  requestProblem,
  type VerificationDecision,
} from './domain/verification';
import type { ListVerificationsQueryDto, RequestVerificationDto } from './dto/verification.dto';
import { VerificationDecided } from './verification.events';
import { VerificationRepository } from './verification.repository';

const PAST: Record<VerificationDecision, string> = {
  approve: 'approved',
  reject: 'rejected',
  revoke: 'revoked',
};

/** US-14.1, 14.2: a Guest asks to be verified as Mahasiswa TC; the Admin approves, rejects or revokes. */
@Injectable()
export class VerificationService {
  constructor(
    private readonly verifications: VerificationRepository,
    private readonly events: EventEmitter2,
  ) {}

  /** My latest request, or null when I never asked. */
  mine(userId: string) {
    return this.verifications.latestFor(userId);
  }

  async request(userId: string, dto: RequestVerificationDto) {
    const year = batchYearProblem(dto.batchYear, new Date());
    if (year) throw new BadRequestException(year);
    const [member, latest] = await Promise.all([
      this.verifications.hasActiveMembership(userId),
      this.verifications.latestFor(userId),
    ]);
    const problem = requestProblem(member, latest);
    if (problem) throw new ConflictException(problem);
    if (await this.verifications.nrpTaken(dto.nrp, userId)) {
      throw new ConflictException('This NRP belongs to another account');
    }
    const created = await this.verifications.create({ userId, ...dto });
    if (!created) throw new ConflictException('A request for this account or NRP already exists');
    return created;
  }

  /** Newest first unless `?sort=createdAt|batchYear:asc|desc` asks otherwise (rule 10). */
  async list(query: ListVerificationsQueryDto) {
    const orderBy = parseSort(query.sort, ['createdAt', 'batchYear'] as const, {
      createdAt: 'desc',
    });
    if (!orderBy) throw new BadRequestException('sort must use createdAt or batchYear');
    const { data, total } = await this.verifications.list(query, skipTake(query), orderBy);
    return paginated(data, total, query);
  }

  /** 404 unknown; 409 when the request is not in the state the decision needs (or was decided meanwhile). */
  async decide(id: string, decision: VerificationDecision, adminId: string, reason: string | null) {
    const request = await this.verifications.findById(id);
    if (!request) throw new NotFoundException('Verification request not found');
    const next = decide(request.status, decision);
    if (!next)
      throw new ConflictException(`A ${request.status} request cannot be ${PAST[decision]}`);
    const done = await this.verifications.decide(id, request.status, {
      status: next,
      reason,
      decidedById: adminId,
    });
    if (!done) throw new ConflictException('The request changed meanwhile, or its NRP is taken');
    const { user } = request;
    this.events.emit(
      VerificationDecided.event,
      new VerificationDecided(user.id, user.name, user.email, next, reason),
    );
    return this.verifications.findById(id);
  }
}
