import { Injectable } from '@nestjs/common';
import { isUniqueViolation } from '../common/prisma-errors';
import type {
  CollaborationKind,
  CollaborationStatus,
  PartnerKind,
  Prisma,
  RelationRequestStatus,
} from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { EVIDENCE_FILE_SELECT } from '../upload/upload.repository';

const PARTNER_SELECT = {
  id: true,
  name: true,
  kind: true,
  contactPerson: true,
  notes: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.PartnerSelect;

const ALUMNUS_SELECT = {
  id: true,
  name: true,
  batchYear: true,
  company: true,
  position: true,
  field: true,
  consentToContact: true,
  contact: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.AlumnusSelect;

const COLLABORATION_SELECT = {
  id: true,
  title: true,
  kind: true,
  status: true,
  value: true,
  endDate: true,
  createdAt: true,
  updatedAt: true,
  partner: { select: { id: true, name: true, kind: true } },
  alumnus: { select: { id: true, name: true, batchYear: true } },
  proker: { select: { id: true, name: true } },
  mou: { select: EVIDENCE_FILE_SELECT },
} satisfies Prisma.CollaborationSelect;

const REQUEST_SELECT = {
  id: true,
  need: true,
  description: true,
  deadline: true,
  status: true,
  response: true,
  createdAt: true,
  updatedAt: true,
  proker: {
    select: { id: true, name: true, department: { select: { id: true, code: true, name: true } } },
  },
  requester: { select: { id: true, name: true } },
  collaboration: { select: { id: true, title: true, status: true } },
} satisfies Prisma.RelationRequestSelect;

type Audit = { createdById: string; updatedById: string };
export type PartnerWrite = Omit<
  Prisma.PartnerUncheckedCreateInput,
  'id' | 'createdAt' | 'updatedAt'
>;
export type AlumnusWrite = Omit<
  Prisma.AlumnusUncheckedCreateInput,
  'id' | 'createdAt' | 'updatedAt'
>;
export type CollaborationWrite = Omit<
  Prisma.CollaborationUncheckedCreateInput,
  'id' | 'createdAt' | 'updatedAt' | 'status' | 'mouFileId'
> &
  Audit;

export interface CollaborationFilter {
  status?: CollaborationStatus | { in: CollaborationStatus[] };
  kind?: CollaborationKind;
  partnerId?: string;
  alumnusId?: string;
  prokerId?: string;
  endDate?: { lte: Date };
  q?: string;
}

export interface RequestFilter {
  prokerId?: string;
  status?: RelationRequestStatus;
  need?: CollaborationKind;
  q?: string;
}

type Page = { skip: number; take: number };

/** US-21 EA books. Null from a partner write means the name is taken (409). */
@Injectable()
export class RelationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async createPartner(data: PartnerWrite) {
    try {
      return await this.prisma.partner.create({ data, select: PARTNER_SELECT });
    } catch (e) {
      if (isUniqueViolation(e)) return null;
      throw e;
    }
  }

  async updatePartner(id: string, data: Partial<PartnerWrite>) {
    try {
      return await this.prisma.partner.update({ where: { id }, data, select: PARTNER_SELECT });
    } catch (e) {
      if (isUniqueViolation(e)) return null;
      throw e;
    }
  }

  findPartner(id: string) {
    return this.prisma.partner.findUnique({ where: { id }, select: PARTNER_SELECT });
  }

  async listPartners(filter: { kind?: PartnerKind; q?: string }, page: Page) {
    const where: Prisma.PartnerWhereInput = {
      kind: filter.kind,
      ...(filter.q && { name: { contains: filter.q, mode: 'insensitive' } }),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.partner.findMany({
        where,
        select: PARTNER_SELECT,
        orderBy: { name: 'asc' },
        ...page,
      }),
      this.prisma.partner.count({ where }),
    ]);
    return { data, total };
  }

  createAlumnus(data: AlumnusWrite) {
    return this.prisma.alumnus.create({ data, select: ALUMNUS_SELECT });
  }

  updateAlumnus(id: string, data: Partial<AlumnusWrite>) {
    return this.prisma.alumnus.update({ where: { id }, data, select: ALUMNUS_SELECT });
  }

  findAlumnus(id: string) {
    return this.prisma.alumnus.findUnique({ where: { id }, select: ALUMNUS_SELECT });
  }

  async listAlumni(filter: { batchYear?: number; q?: string }, page: Page) {
    const where: Prisma.AlumnusWhereInput = {
      batchYear: filter.batchYear,
      ...(filter.q && {
        OR: ['name', 'company', 'position', 'field'].map((f) => ({
          [f]: { contains: filter.q, mode: 'insensitive' },
        })),
      }),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.alumnus.findMany({
        where,
        select: ALUMNUS_SELECT,
        orderBy: [{ batchYear: 'desc' }, { name: 'asc' }],
        ...page,
      }),
      this.prisma.alumnus.count({ where }),
    ]);
    return { data, total };
  }

  /** A live (not soft-deleted) proker exists. */
  async prokerExists(id: string): Promise<boolean> {
    return (await this.prisma.proker.count({ where: { id, deletedAt: null } })) > 0;
  }

  createCollaboration(data: CollaborationWrite) {
    return this.prisma.collaboration.create({ data, select: COLLABORATION_SELECT });
  }

  updateCollaboration(id: string, data: Prisma.CollaborationUncheckedUpdateInput) {
    return this.prisma.collaboration.update({
      where: { id },
      data,
      select: COLLABORATION_SELECT,
    });
  }

  /**
   * Moves the status only if it is still `from`, so two EA members clicking at once cannot both win.
   * False when someone else moved it first.
   */
  async moveCollaboration(
    id: string,
    from: CollaborationStatus,
    to: CollaborationStatus,
    userId: string,
  ): Promise<boolean> {
    const { count } = await this.prisma.collaboration.updateMany({
      where: { id, status: from },
      data: { status: to, updatedById: userId },
    });
    return count > 0;
  }

  findCollaboration(id: string) {
    return this.prisma.collaboration.findUnique({ where: { id }, select: COLLABORATION_SELECT });
  }

  findCollaborationState(id: string) {
    return this.prisma.collaboration.findUnique({
      where: { id },
      select: { status: true, mouFileId: true },
    });
  }

  async listCollaborations(filter: CollaborationFilter, page: Page) {
    const where: Prisma.CollaborationWhereInput = {
      status: filter.status,
      kind: filter.kind,
      partnerId: filter.partnerId,
      alumnusId: filter.alumnusId,
      prokerId: filter.prokerId,
      endDate: filter.endDate,
      ...(filter.q && { title: { contains: filter.q, mode: 'insensitive' } }),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.collaboration.findMany({
        where,
        select: COLLABORATION_SELECT,
        // Running ones with the nearest end first; no end date last.
        orderBy: [{ endDate: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }],
        ...page,
      }),
      this.prisma.collaboration.count({ where }),
    ]);
    return { data, total };
  }

  createRequest(data: Prisma.RelationRequestUncheckedCreateInput) {
    return this.prisma.relationRequest.create({ data, select: REQUEST_SELECT });
  }

  findRequest(id: string) {
    return this.prisma.relationRequest.findUnique({ where: { id }, select: REQUEST_SELECT });
  }

  /** What a status change decides on, plus the requester to email. */
  findRequestState(id: string) {
    return this.prisma.relationRequest.findUnique({
      where: { id },
      select: {
        status: true,
        proker: { select: { id: true, name: true } },
        requester: { select: { id: true, name: true, email: true } },
      },
    });
  }

  /** Conditional on the old status, like `moveCollaboration`; null when someone else moved it first. */
  async moveRequest(
    id: string,
    from: RelationRequestStatus,
    data: Prisma.RelationRequestUncheckedUpdateManyInput,
  ) {
    const { count } = await this.prisma.relationRequest.updateMany({
      where: { id, status: from },
      data,
    });
    return count > 0 ? this.findRequest(id) : null;
  }

  async listRequests(filter: RequestFilter, page: Page) {
    const where: Prisma.RelationRequestWhereInput = {
      prokerId: filter.prokerId,
      status: filter.status,
      need: filter.need,
      ...(filter.q && {
        OR: [
          { description: { contains: filter.q, mode: 'insensitive' } },
          { proker: { name: { contains: filter.q, mode: 'insensitive' } } },
        ],
      }),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.relationRequest.findMany({
        where,
        select: REQUEST_SELECT,
        orderBy: [{ deadline: 'asc' }, { createdAt: 'asc' }],
        ...page,
      }),
      this.prisma.relationRequest.count({ where }),
    ]);
    return { data, total };
  }
}
