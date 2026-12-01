import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { paginated, skipTake } from '../common/pagination';
import { wibDay, wibYmd } from '../common/wib';
import { can } from '../policy/domain/policy';
import { PolicyService } from '../policy/policy.service';
import { EVIDENCE_FILES } from '../upload/domain/upload-rules';
import { UploadService } from '../upload/upload.service';
import {
  deadlineProblem,
  moveProblem,
  nextMoves,
  RESULT_STATUSES,
  type DesignRole,
} from './domain/design';
import type {
  CreateDesignRequestDto,
  DesignResultDto,
  ListDesignRequestsQueryDto,
  MoveDesignDto,
} from './dto/design.dto';
import { DesignStatusChanged } from './design.events';
import { DesignRepository, type DesignRow } from './design.repository';

/** The moves this viewer may make next, so the page shows exactly those buttons. */
const withMoves = (r: DesignRow, roles: DesignRole[]) => ({
  ...r,
  nextMoves: roles.flatMap((role) => nextMoves(r.status, role)),
});

/**
 * US-23.1, 23.2: a proker's PIC, biro leads or Kadep/Sekdep ask Biro Creative Design for a design; CMI accepts
 * (with a designer), works and uploads; the requester approves or asks for up to two revisions.
 */
@Injectable()
export class DesignService {
  constructor(
    private readonly designs: DesignRepository,
    private readonly uploads: UploadService,
    private readonly policy: PolicyService,
    private readonly events: EventEmitter2,
  ) {}

  /** US-23.1: the guard already checked the proker (404) and the requester (403). 400 for a deadline < H+3. */
  async create(
    prokerId: string,
    userId: string,
    dto: CreateDesignRequestDto,
    brief?: Express.Multer.File,
  ) {
    const now = new Date();
    const deadline = wibDay(dto.deadline);
    const problem = deadlineProblem(deadline, wibDay(wibYmd(now)));
    if (problem) throw new BadRequestException(problem);
    const stored = brief
      ? await this.uploads.store(brief, userId, { kind: 'DESIGN_BRIEF', accept: EVIDENCE_FILES })
      : null;
    try {
      const created = await this.designs.create({
        ...dto,
        deadline,
        prokerId,
        requesterId: userId,
        briefFileId: stored?.id ?? null,
      });
      return withMoves(created, ['REQUESTER']);
    } catch (e) {
      await this.uploads.remove(stored?.id);
      throw e;
    }
  }

  /** Biro Creative Design's queue, nearest deadline first. */
  async queue(query: ListDesignRequestsQueryDto) {
    const { data, total } = await this.designs.list(query, skipTake(query));
    return paginated(
      data.map((r) => withMoves(r, ['CMI'])),
      total,
      query,
    );
  }

  /** The requests I filed, with the decisions waiting for me. */
  async mine(userId: string, query: ListDesignRequestsQueryDto) {
    const { data, total } = await this.designs.list(
      { ...query, requesterId: userId },
      skipTake(query),
    );
    return paginated(
      data.map((r) => withMoves(r, ['REQUESTER'])),
      total,
      query,
    );
  }

  /** A proker's requests, for its page (the guard checked `design:view` on the proker). */
  async ofProker(userId: string, prokerId: string, query: ListDesignRequestsQueryDto) {
    const { data, total } = await this.designs.list({ ...query, prokerId }, skipTake(query));
    const cmi = await this.isCmi(userId);
    return paginated(
      data.map((r) => withMoves(r, this.roles(r.requester.id === userId, cmi))),
      total,
      query,
    );
  }

  /** One request: its requester, Creative Design, and whoever may see the proker's requests. */
  async detail(userId: string, id: string) {
    const found = await this.designs.findById(id);
    if (!found) throw new NotFoundException('Design request not found');
    const mine = found.requester.id === userId;
    const cmi = await this.isCmi(userId);
    if (
      !mine &&
      !cmi &&
      !(await this.policy.allows(userId, 'design:view', 'proker', found.proker.id))
    ) {
      throw new ForbiddenException('You cannot see this design request');
    }
    return withMoves(found, this.roles(mine, cmi));
  }

  /**
   * US-23.2, 23.3: 404 unknown; 403 a step of the other side; 400 missing designer / reason / note; 409 a step the
   * workflow lacks, a third revision, no result yet, or someone moved it first. Emails the other side.
   */
  async move(userId: string, id: string, dto: MoveDesignDto) {
    const current = await this.designs.findState(id);
    if (!current) throw new NotFoundException('Design request not found');
    const mine = current.requesterId === userId;
    const cmi = await this.isCmi(userId);
    const roles = this.roles(mine, cmi);
    const [first] = roles;
    if (!first) throw new ForbiddenException('You cannot move this design request');
    // Someone who is both requester and CMI acts in whichever role owns the step.
    const role = roles.find((r) => nextMoves(current.status, r).includes(dto.status)) ?? first;
    if (dto.status === 'ACCEPTED' && dto.designerMembershipId) {
      if (!(await this.designs.isDesigner(dto.designerMembershipId))) {
        throw new BadRequestException('The designer must be an active Biro Creative Design member');
      }
    }
    const problem = moveProblem(current.status, dto.status, role, {
      revisions: current.revisions,
      hasResult: !!current.resultFileId || !!current.resultLink,
      hasDesigner: !!dto.designerMembershipId,
      note: dto.note,
    });
    if (problem) throw new HttpException(problem.message, problem.status);

    const moved = await this.designs.move(id, current.status, {
      status: dto.status,
      ...(dto.status === 'ACCEPTED' && { designerMembershipId: dto.designerMembershipId }),
      ...(dto.status === 'REVISION' && { revisions: current.revisions + 1 }),
      ...((dto.status === 'REJECTED' || dto.status === 'REVISION') && { note: dto.note ?? null }),
    });
    if (!moved) throw new ConflictException('The request was changed meanwhile; reload it');

    const designer = current.designer?.user;
    const to = role === 'CMI' ? current.requester : designer;
    if (to) {
      this.events.emit(
        DesignStatusChanged.event,
        new DesignStatusChanged(
          id,
          current.prokerId,
          current.proker.name,
          dto.status,
          dto.note ?? null,
          {
            userId: to.id,
            name: to.name,
            email: to.email,
          },
        ),
      );
    }
    return this.detail(userId, id);
  }

  /** US-23.2: CMI uploads the result (file and/or link) while working; a new file replaces the old one. */
  async setResult(
    userId: string,
    id: string,
    dto: DesignResultDto,
    file: Express.Multer.File | undefined,
  ) {
    if (!file && !dto.resultLink) throw new BadRequestException('Attach the design or give a link');
    const current = await this.designs.findState(id);
    if (!current) throw new NotFoundException('Design request not found');
    if (!RESULT_STATUSES.includes(current.status)) {
      throw new ConflictException('A result is uploaded while the request is being worked on');
    }
    const stored = file
      ? await this.uploads.store(file, userId, { kind: 'DESIGN_RESULT', accept: EVIDENCE_FILES })
      : null;
    const updated = await this.designs.setResult(id, {
      ...(stored && { resultFileId: stored.id }),
      ...(dto.resultLink && { resultLink: dto.resultLink }),
    });
    if (stored) await this.uploads.remove(current.resultFileId);
    return withMoves(updated, ['CMI']);
  }

  /** The brief attachment or the result file, for whoever may see the request. */
  async file(userId: string, id: string, which: 'brief' | 'result') {
    const r = await this.detail(userId, id);
    return this.uploads.open(which === 'brief' ? r.briefFile?.id : r.resultFile?.id);
  }

  /** The Biro Creative Design members a request can be assigned to. */
  designers() {
    return this.designs.designers();
  }

  private roles(mine: boolean, cmi: boolean): DesignRole[] {
    return [...(mine ? (['REQUESTER'] as const) : []), ...(cmi ? (['CMI'] as const) : [])];
  }

  private async isCmi(userId: string): Promise<boolean> {
    return can(await this.policy.actorFor(userId), 'design:process');
  }
}
