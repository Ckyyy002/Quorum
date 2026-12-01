import { Injectable } from '@nestjs/common';
import type { DesignKind, DesignStatus, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { EVIDENCE_FILE_SELECT } from '../upload/upload.repository';
import { CMI_DEPARTMENT_CODE, CREATIVE_DESIGN_BIRO } from './domain/design';

const REQUEST_SELECT = {
  id: true,
  kind: true,
  brief: true,
  size: true,
  deadline: true,
  status: true,
  revisions: true,
  note: true,
  resultLink: true,
  createdAt: true,
  updatedAt: true,
  briefFile: { select: EVIDENCE_FILE_SELECT },
  resultFile: { select: EVIDENCE_FILE_SELECT },
  proker: {
    select: { id: true, name: true, department: { select: { id: true, name: true } } },
  },
  requester: { select: { id: true, name: true } },
  designer: { select: { id: true, user: { select: { name: true } } } },
} satisfies Prisma.DesignRequestSelect;

export type DesignRow = Prisma.DesignRequestGetPayload<{ select: typeof REQUEST_SELECT }>;

/** Active Biro Creative Design members in the active period: the people a request can be assigned to. */
const DESIGNER_WHERE = {
  endedAt: null,
  period: { isActive: true },
  biro: { code: CREATIVE_DESIGN_BIRO, department: { code: CMI_DEPARTMENT_CODE } },
} satisfies Prisma.MembershipWhereInput;

export interface RequestFilter {
  prokerId?: string;
  requesterId?: string;
  status?: DesignStatus;
  kind?: DesignKind;
  q?: string;
}

/** US-23.1, 23.2 design requests. */
@Injectable()
export class DesignRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(data: Prisma.DesignRequestUncheckedCreateInput) {
    return this.prisma.designRequest.create({ data, select: REQUEST_SELECT });
  }

  findById(id: string) {
    return this.prisma.designRequest.findUnique({ where: { id }, select: REQUEST_SELECT });
  }

  /** What a move decides on, plus who to email. */
  findState(id: string) {
    return this.prisma.designRequest.findUnique({
      where: { id },
      select: {
        status: true,
        revisions: true,
        prokerId: true,
        requesterId: true,
        briefFileId: true,
        resultFileId: true,
        resultLink: true,
        designerMembershipId: true,
        proker: { select: { name: true } },
        requester: { select: { id: true, name: true, email: true } },
        designer: { select: { user: { select: { id: true, name: true, email: true } } } },
      },
    });
  }

  /**
   * Moves the status only if it is still `from`, so a double click or two CMI members cannot both move it.
   * False when someone else moved it first.
   */
  async move(
    id: string,
    from: DesignStatus,
    data: Prisma.DesignRequestUncheckedUpdateManyInput,
  ): Promise<boolean> {
    const { count } = await this.prisma.designRequest.updateMany({
      where: { id, status: from },
      data,
    });
    return count > 0;
  }

  setResult(id: string, data: { resultFileId?: string; resultLink?: string }) {
    return this.prisma.designRequest.update({ where: { id }, data, select: REQUEST_SELECT });
  }

  async list(filter: RequestFilter, page: { skip: number; take: number }) {
    const where: Prisma.DesignRequestWhereInput = {
      prokerId: filter.prokerId,
      requesterId: filter.requesterId,
      status: filter.status,
      kind: filter.kind,
      ...(filter.q && {
        OR: [
          { brief: { contains: filter.q, mode: 'insensitive' } },
          { proker: { name: { contains: filter.q, mode: 'insensitive' } } },
        ],
      }),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.designRequest.findMany({
        where,
        select: REQUEST_SELECT,
        orderBy: [{ deadline: 'asc' }, { createdAt: 'asc' }],
        ...page,
      }),
      this.prisma.designRequest.count({ where }),
    ]);
    return { data, total };
  }

  designers() {
    return this.prisma.membership.findMany({
      where: DESIGNER_WHERE,
      select: { id: true, user: { select: { name: true } } },
      orderBy: { user: { name: 'asc' } },
    });
  }

  async isDesigner(membershipId: string): Promise<boolean> {
    return (
      (await this.prisma.membership.count({ where: { ...DESIGNER_WHERE, id: membershipId } })) > 0
    );
  }
}
