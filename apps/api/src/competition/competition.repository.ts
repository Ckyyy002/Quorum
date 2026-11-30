import { Injectable } from '@nestjs/common';
import type { CompetitionCategory, CompetitionLevel, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { EVIDENCE_FILE_SELECT } from '../upload/upload.repository';

const SELECT = {
  id: true,
  name: true,
  organizer: true,
  category: true,
  level: true,
  registrationDeadline: true,
  fee: true,
  link: true,
  archivedAt: true,
  createdAt: true,
  updatedAt: true,
  poster: { select: EVIDENCE_FILE_SELECT },
} satisfies Prisma.CompetitionSelect;

type DeadlineRange = { gte?: Date; lt?: Date; lte?: Date };

export interface CompetitionFilter {
  category?: CompetitionCategory;
  level?: CompetitionLevel;
  /** The derived status and the requested day range; both must hold. */
  deadline: DeadlineRange[];
  q?: string;
  includeArchived: boolean;
}

export type CompetitionWrite = Omit<
  Prisma.CompetitionUncheckedCreateInput,
  'id' | 'createdAt' | 'updatedAt' | 'archivedAt'
>;

/** US-17 competitions. */
@Injectable()
export class CompetitionRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(data: CompetitionWrite) {
    return this.prisma.competition.create({ data, select: SELECT });
  }

  update(id: string, data: Partial<CompetitionWrite>) {
    return this.prisma.competition.update({ where: { id }, data, select: SELECT });
  }

  findById(id: string) {
    return this.prisma.competition.findUnique({ where: { id }, select: SELECT });
  }

  /** Null for an unknown competition; `posterFileId` null when it has no poster. */
  findPoster(id: string) {
    return this.prisma.competition.findUnique({ where: { id }, select: { posterFileId: true } });
  }

  async list(
    filter: CompetitionFilter,
    page: { skip: number; take: number },
    orderBy: Prisma.CompetitionOrderByWithRelationInput,
  ) {
    const where: Prisma.CompetitionWhereInput = {
      category: filter.category,
      level: filter.level,
      AND: filter.deadline.map((registrationDeadline) => ({ registrationDeadline })),
      ...(!filter.includeArchived && { archivedAt: null }),
      ...(filter.q && {
        OR: [
          { name: { contains: filter.q, mode: 'insensitive' } },
          { organizer: { contains: filter.q, mode: 'insensitive' } },
        ],
      }),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.competition.findMany({ where, select: SELECT, orderBy, ...page }),
      this.prisma.competition.count({ where }),
    ]);
    return { data, total };
  }

  /** False when it was archived already (or meanwhile). */
  async archive(id: string, userId: string): Promise<boolean> {
    const { count } = await this.prisma.competition.updateMany({
      where: { id, archivedAt: null },
      data: { archivedAt: new Date(), updatedById: userId },
    });
    return count > 0;
  }
}
