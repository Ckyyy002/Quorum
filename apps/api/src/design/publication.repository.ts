import { Injectable } from '@nestjs/common';
import type { Prisma, PublicationStatus, SocialPlatform } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { EVIDENCE_FILE_SELECT } from '../upload/upload.repository';

const PUBLICATION_SELECT = {
  id: true,
  platform: true,
  caption: true,
  scheduledAt: true,
  status: true,
  postLink: true,
  postedAt: true,
  reach: true,
  likes: true,
  comments: true,
  createdAt: true,
  requester: { select: { id: true, name: true } },
  designRequest: {
    select: {
      id: true,
      kind: true,
      resultLink: true,
      resultFile: { select: EVIDENCE_FILE_SELECT },
      proker: { select: { id: true, name: true } },
    },
  },
} satisfies Prisma.PublicationSelect;

const DOCUMENTATION_SELECT = {
  id: true,
  title: true,
  videoLink: true,
  createdAt: true,
  file: { select: EVIDENCE_FILE_SELECT },
  designRequest: { select: { id: true, kind: true } },
  uploadedBy: { select: { id: true, name: true } },
} satisfies Prisma.DocumentationSelect;

/** US-23.3–23.5 publications (Biro Sosial Media) and documentation. */
@Injectable()
export class PublicationRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** What a publish request decides on. */
  findDesign(designRequestId: string) {
    return this.prisma.designRequest.findUnique({
      where: { id: designRequestId },
      select: { status: true, requesterId: true, prokerId: true },
    });
  }

  /** Throws a unique violation when the design already has a live post on that platform. */
  create(data: Prisma.PublicationUncheckedCreateInput) {
    return this.prisma.publication.create({ data, select: PUBLICATION_SELECT });
  }

  findById(id: string) {
    return this.prisma.publication.findUnique({ where: { id }, select: PUBLICATION_SELECT });
  }

  /** What a status change decides on, plus who to email. */
  findState(id: string) {
    return this.prisma.publication.findUnique({
      where: { id },
      select: {
        status: true,
        platform: true,
        designRequestId: true,
        requester: { select: { id: true, name: true, email: true } },
        designRequest: { select: { proker: { select: { name: true } } } },
      },
    });
  }

  /**
   * Changes the post only if it is still `from`, so posting and cancelling at the same time cannot both win.
   * False when someone else changed it first.
   */
  async change(
    id: string,
    from: PublicationStatus,
    data: Prisma.PublicationUncheckedUpdateManyInput,
  ): Promise<boolean> {
    const { count } = await this.prisma.publication.updateMany({
      where: { id, status: from },
      data,
    });
    return count > 0;
  }

  ofDesign(designRequestId: string) {
    return this.prisma.publication.findMany({
      where: { designRequestId },
      select: PUBLICATION_SELECT,
      orderBy: { scheduledAt: 'asc' },
    });
  }

  /** US-23.4: live posts in [from, before), earliest first; cancelled ones are left out. */
  calendar(from: Date, before: Date, platform?: SocialPlatform) {
    return this.prisma.publication.findMany({
      where: { scheduledAt: { gte: from, lt: before }, status: { not: 'CANCELLED' }, platform },
      select: PUBLICATION_SELECT,
      orderBy: { scheduledAt: 'asc' },
    });
  }

  /** The proker a design request belongs to, to check a documentation link. */
  async designProker(designRequestId: string): Promise<string | null> {
    const found = await this.prisma.designRequest.findUnique({
      where: { id: designRequestId },
      select: { prokerId: true },
    });
    return found?.prokerId ?? null;
  }

  createDocumentation(data: Prisma.DocumentationUncheckedCreateInput) {
    return this.prisma.documentation.create({ data, select: DOCUMENTATION_SELECT });
  }

  async documentation(
    prokerId: string,
    q: string | undefined,
    page: { skip: number; take: number },
  ) {
    const where: Prisma.DocumentationWhereInput = {
      prokerId,
      ...(q && { title: { contains: q, mode: 'insensitive' } }),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.documentation.findMany({
        where,
        select: DOCUMENTATION_SELECT,
        orderBy: { createdAt: 'desc' },
        ...page,
      }),
      this.prisma.documentation.count({ where }),
    ]);
    return { data, total };
  }

  findDocumentation(id: string) {
    return this.prisma.documentation.findUnique({
      where: { id },
      select: { prokerId: true, fileId: true },
    });
  }
}
