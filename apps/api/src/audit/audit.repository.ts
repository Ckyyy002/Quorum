import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import type { AuditEntity } from '../common/audit.events';
import { PrismaService } from '../prisma/prisma.service';

/** US-12.1 audit entries; append-only (no update or delete). */
@Injectable()
export class AuditRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(data: {
    actorId: string;
    entity: AuditEntity;
    entityId: string;
    action: string;
    before: Record<string, unknown> | null;
    after: Record<string, unknown> | null;
  }) {
    return this.prisma.auditLog.create({
      data: {
        ...data,
        // `changes()` already round-tripped the values through JSON; Prisma needs DbNull for SQL NULL.
        before: data.before === null ? Prisma.DbNull : (data.before as Prisma.InputJsonObject),
        after: data.after === null ? Prisma.DbNull : (data.after as Prisma.InputJsonObject),
      },
    });
  }

  async list(
    filter: {
      actorId?: string;
      entity?: AuditEntity;
      entityId?: string;
      from?: Date;
      before?: Date;
    },
    page: { skip: number; take: number },
  ) {
    const where: Prisma.AuditLogWhereInput = {
      actorId: filter.actorId,
      entity: filter.entity,
      entityId: filter.entityId,
      createdAt: { gte: filter.from, lt: filter.before },
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          entity: true,
          entityId: true,
          action: true,
          before: true,
          after: true,
          createdAt: true,
          actor: { select: { id: true, name: true } },
        },
        ...page,
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    return { data, total };
  }
}
