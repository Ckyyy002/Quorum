import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { paginated, skipTake } from '../common/pagination';
import { wibDay } from '../common/wib';
import { SIGNED_FILES } from '../upload/domain/upload-rules';
import { UploadService } from '../upload/upload.service';
import {
  ACTIVE_COLLABORATION,
  canMoveCollaboration,
  canMoveRequest,
  contactProblem,
  counterpartProblem,
  deadlineProblem,
  endingSoon,
  endingSoonCutoff,
  type CollaborationStatus,
} from './domain/relations';
import type {
  CollaborationStatusDto,
  CreateAlumnusDto,
  CreateCollaborationDto,
  CreatePartnerDto,
  CreateRelationRequestDto,
  ListAlumniQueryDto,
  ListCollaborationsQueryDto,
  ListPartnersQueryDto,
  ListRelationRequestsQueryDto,
  RelationRequestStatusDto,
  UpdateAlumnusDto,
  UpdateCollaborationDto,
  UpdatePartnerDto,
} from './dto/relations.dto';
import { RelationRequestUpdated } from './relations.events';
import { RelationsRepository } from './relations.repository';

const NAME_TAKEN = 'Another partner already has this name';

/** US-21: Departemen EA keeps partners, alumni and collaborations, and answers departments' relation requests. */
@Injectable()
export class RelationsService {
  constructor(
    private readonly repo: RelationsRepository,
    private readonly uploads: UploadService,
    private readonly events: EventEmitter2,
  ) {}

  /** US-21.1: 409 for a name another partner already has. */
  async createPartner(userId: string, dto: CreatePartnerDto) {
    const created = await this.repo.createPartner({
      ...dto,
      createdById: userId,
      updatedById: userId,
    });
    if (!created) throw new ConflictException(NAME_TAKEN);
    return created;
  }

  async updatePartner(id: string, userId: string, dto: UpdatePartnerDto) {
    await this.partner(id);
    const updated = await this.repo.updatePartner(id, { ...dto, updatedById: userId });
    if (!updated) throw new ConflictException(NAME_TAKEN);
    return updated;
  }

  async partner(id: string) {
    const found = await this.repo.findPartner(id);
    if (!found) throw new NotFoundException('Partner not found');
    return found;
  }

  async listPartners(query: ListPartnersQueryDto) {
    const { data, total } = await this.repo.listPartners(query, skipTake(query));
    return paginated(data, total, query);
  }

  /** US-21.2: 400 for a contact without consent. */
  createAlumnus(userId: string, dto: CreateAlumnusDto) {
    const consent = dto.consentToContact ?? false;
    this.check(contactProblem(consent, dto.contact));
    return this.repo.createAlumnus({
      ...dto,
      consentToContact: consent,
      createdById: userId,
      updatedById: userId,
    });
  }

  /** US-21.2: withdrawing consent also erases the stored contact. */
  async updateAlumnus(id: string, userId: string, dto: UpdateAlumnusDto) {
    const current = await this.alumnus(id);
    const consent = dto.consentToContact ?? current.consentToContact;
    this.check(contactProblem(consent, dto.contact));
    return this.repo.updateAlumnus(id, {
      ...dto,
      contact: consent ? (dto.contact ?? current.contact) : null,
      updatedById: userId,
    });
  }

  async alumnus(id: string) {
    const found = await this.repo.findAlumnus(id);
    if (!found) throw new NotFoundException('Alumnus not found');
    return found;
  }

  async listAlumni(query: ListAlumniQueryDto) {
    const { data, total } = await this.repo.listAlumni(query, skipTake(query));
    return paginated(data, total, query);
  }

  /** US-21.3: exactly one counterpart (400); an unknown partner, alumnus or proker is a 404. */
  async createCollaboration(userId: string, dto: CreateCollaborationDto) {
    this.check(counterpartProblem(dto.partnerId, dto.alumnusId));
    if (dto.partnerId) await this.partner(dto.partnerId);
    if (dto.alumnusId) await this.alumnus(dto.alumnusId);
    await this.checkProker(dto.prokerId);
    return withFlag(
      await this.repo.createCollaboration({
        ...dto,
        endDate: dto.endDate ? wibDay(dto.endDate) : null,
        createdById: userId,
        updatedById: userId,
      }),
    );
  }

  async updateCollaboration(id: string, userId: string, dto: UpdateCollaborationDto) {
    await this.collaboration(id);
    await this.checkProker(dto.prokerId);
    return withFlag(
      await this.repo.updateCollaboration(id, {
        ...dto,
        ...(dto.endDate && { endDate: wibDay(dto.endDate) }),
        updatedById: userId,
      }),
    );
  }

  /** US-21.3: 409 for a move the status table refuses, or when someone else moved it first. */
  async moveCollaboration(id: string, userId: string, { status }: CollaborationStatusDto) {
    const current = await this.repo.findCollaborationState(id);
    if (!current) throw new NotFoundException('Collaboration not found');
    if (!canMoveCollaboration(current.status, status)) {
      throw new ConflictException(
        `Cannot move a collaboration from ${current.status} to ${status}`,
      );
    }
    if (!(await this.repo.moveCollaboration(id, current.status, status, userId))) {
      throw new ConflictException('The collaboration was changed meanwhile; reload it');
    }
    return this.collaboration(id);
  }

  async collaboration(id: string) {
    const found = await this.repo.findCollaboration(id);
    if (!found) throw new NotFoundException('Collaboration not found');
    return withFlag(found);
  }

  /** US-21.3: `endingSoon=true` keeps running ones ending within 30 days (overdue ones too). */
  async listCollaborations(query: ListCollaborationsQueryDto, now = new Date()) {
    const { endingSoon: soon, ...filter } = query;
    const { data, total } = await this.repo.listCollaborations(
      {
        ...filter,
        // The same rule as `endingSoon`, as a SQL filter so the page count stays right.
        ...(soon && {
          status: {
            in: ACTIVE_COLLABORATION.filter((s) => !filter.status || s === filter.status),
          },
          endDate: { lte: endingSoonCutoff(now) },
        }),
      },
      skipTake(query),
    );
    return paginated(
      data.map((c) => withFlag(c, now)),
      total,
      query,
    );
  }

  /** US-21.3: the MoU is a PDF up to 10 MB; a new one replaces (and deletes) the old file. */
  async setMou(id: string, userId: string, file: Express.Multer.File | undefined) {
    if (!file) throw new BadRequestException('file is required');
    const current = await this.repo.findCollaborationState(id);
    if (!current) throw new NotFoundException('Collaboration not found');
    const stored = await this.uploads.store(file, userId, { kind: 'MOU', accept: SIGNED_FILES });
    const updated = await this.repo.updateCollaboration(id, {
      mouFileId: stored.id,
      updatedById: userId,
    });
    await this.uploads.remove(current.mouFileId);
    return withFlag(updated);
  }

  async mou(id: string) {
    return this.uploads.open((await this.repo.findCollaborationState(id))?.mouFileId);
  }

  /** US-21.4: the guard already checked the proker (404) and the Kadep/Sekdep (403). */
  createRequest(prokerId: string, userId: string, dto: CreateRelationRequestDto) {
    const deadline = wibDay(dto.deadline);
    this.check(deadlineProblem(deadline, new Date()));
    return this.repo.createRequest({
      prokerId,
      need: dto.need,
      description: dto.description,
      deadline,
      requesterId: userId,
      updatedById: userId,
    });
  }

  /** US-21.4: 409 for a move the table refuses; the requester is emailed through an event. */
  async moveRequest(id: string, userId: string, dto: RelationRequestStatusDto) {
    const current = await this.repo.findRequestState(id);
    if (!current) throw new NotFoundException('Relation request not found');
    if (!canMoveRequest(current.status, dto.status)) {
      throw new ConflictException(`Cannot move a request from ${current.status} to ${dto.status}`);
    }
    if (dto.collaborationId) await this.collaboration(dto.collaborationId);
    const updated = await this.repo.moveRequest(id, current.status, {
      status: dto.status,
      response: dto.response ?? null,
      ...(dto.collaborationId && { collaborationId: dto.collaborationId }),
      updatedById: userId,
    });
    if (!updated) throw new ConflictException('The request was changed meanwhile; reload it');
    const { requester } = current;
    this.events.emit(
      RelationRequestUpdated.event,
      new RelationRequestUpdated(id, current.proker.name, dto.status, dto.response ?? null, {
        userId: requester.id,
        name: requester.name,
        email: requester.email,
      }),
    );
    return updated;
  }

  async request(id: string) {
    const found = await this.repo.findRequest(id);
    if (!found) throw new NotFoundException('Relation request not found');
    return found;
  }

  async listRequests(query: ListRelationRequestsQueryDto, prokerId?: string) {
    const { data, total } = await this.repo.listRequests({ ...query, prokerId }, skipTake(query));
    return paginated(data, total, query);
  }

  private async checkProker(prokerId: string | undefined) {
    if (prokerId && !(await this.repo.prokerExists(prokerId))) {
      throw new NotFoundException('Proker not found');
    }
  }

  private check(problem: string | null) {
    if (problem) throw new BadRequestException(problem);
  }
}

/** Every collaboration response carries its derived "ending soon" flag (US-21.3). */
const withFlag = <T extends { status: CollaborationStatus; endDate: Date | null }>(
  c: T,
  now = new Date(),
) => ({ ...c, endingSoon: endingSoon(c, now) });
