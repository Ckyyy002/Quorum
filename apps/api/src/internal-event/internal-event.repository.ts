import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { EVIDENCE_FILE_SELECT } from '../upload/upload.repository';
import { registerProblem, type RecapRow } from './domain/internal-event';

const EVENT_SELECT = {
  id: true,
  name: true,
  description: true,
  startsAt: true,
  endsAt: true,
  place: true,
  audience: true,
  quota: true,
  registrationDeadline: true,
  status: true,
  publishedAt: true,
  attendanceOpen: true,
  createdAt: true,
  updatedAt: true,
  poster: { select: EVIDENCE_FILE_SELECT },
  _count: { select: { registrations: true } },
} satisfies Prisma.InternalEventSelect;

export type EventRow = Prisma.InternalEventGetPayload<{ select: typeof EVENT_SELECT }>;

export type EventWrite = Omit<
  Prisma.InternalEventUncheckedCreateInput,
  'id' | 'createdAt' | 'updatedAt' | 'status' | 'publishedAt' | 'attendanceOpen'
>;

/** Why a registration did not happen, so the service picks the status code. */
export type RegisterResult = { ok: true } | { ok: false; problem: string };

/** US-20 internal events and their registrations. */
@Injectable()
export class InternalEventRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(data: EventWrite) {
    return this.prisma.internalEvent.create({ data, select: EVENT_SELECT });
  }

  update(id: string, data: Prisma.InternalEventUncheckedUpdateInput) {
    return this.prisma.internalEvent.update({ where: { id }, data, select: EVENT_SELECT });
  }

  findById(id: string) {
    return this.prisma.internalEvent.findUnique({ where: { id }, select: EVENT_SELECT });
  }

  /** The facts the writes decide on, including the QR secret (never returned to clients). */
  findState(id: string) {
    return this.prisma.internalEvent.findUnique({
      where: { id },
      select: {
        status: true,
        startsAt: true,
        endsAt: true,
        registrationDeadline: true,
        audience: true,
        quota: true,
        posterFileId: true,
        attendanceOpen: true,
        qrSecret: true,
        _count: { select: { registrations: true } },
      },
    });
  }

  async list(
    filter: {
      /** IA also sees drafts. */
      includeDrafts: boolean;
      endsAt: { gt: Date } | { lte: Date };
      q?: string;
    },
    page: { skip: number; take: number },
    orderBy: Prisma.InternalEventOrderByWithRelationInput,
  ) {
    const where: Prisma.InternalEventWhereInput = {
      endsAt: filter.endsAt,
      ...(!filter.includeDrafts && { status: 'PUBLISHED' }),
      ...(filter.q && { name: { contains: filter.q, mode: 'insensitive' } }),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.internalEvent.findMany({ where, select: EVENT_SELECT, orderBy, ...page }),
      this.prisma.internalEvent.count({ where }),
    ]);
    return { data, total };
  }

  /** False when it was published already (or meanwhile). */
  async publish(id: string, userId: string): Promise<boolean> {
    const { count } = await this.prisma.internalEvent.updateMany({
      where: { id, status: 'DRAFT' },
      data: { status: 'PUBLISHED', publishedAt: new Date(), updatedById: userId },
    });
    return count > 0;
  }

  findRegistration(eventId: string, userId: string) {
    return this.prisma.eventRegistration.findUnique({
      where: { eventId_userId: { eventId, userId } },
      select: { id: true, attendedAt: true, createdAt: true },
    });
  }

  /**
   * US-20.2: locks the event row (`FOR UPDATE`) so two people cannot take the last seat at once, then checks
   * the deadline and quota against the count inside the lock and inserts the registration.
   */
  register(eventId: string, userId: string, now: Date): Promise<RegisterResult> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "InternalEvent" WHERE id = ${eventId} FOR UPDATE`;
      const event = await tx.internalEvent.findUniqueOrThrow({
        where: { id: eventId },
        select: { registrationDeadline: true, quota: true },
      });
      const registered = await tx.eventRegistration.count({ where: { eventId } });
      // Inside the lock the checks cannot go stale; the unique index on (eventId, userId) stays as a backstop.
      const mine = await tx.eventRegistration.count({ where: { eventId, userId } });
      if (mine > 0) return { ok: false, problem: 'You are registered already' };
      const problem = registerProblem(event, registered, now);
      if (problem) return { ok: false, problem };
      await tx.eventRegistration.create({ data: { eventId, userId } });
      return { ok: true };
    });
  }

  async cancel(eventId: string, userId: string): Promise<void> {
    await this.prisma.eventRegistration.deleteMany({ where: { eventId, userId } });
  }

  /** Marks the registration attended; false when it was marked already. */
  async markAttended(eventId: string, userId: string): Promise<boolean> {
    const { count } = await this.prisma.eventRegistration.updateMany({
      where: { eventId, userId, attendedAt: null },
      data: { attendedAt: new Date() },
    });
    return count > 0;
  }

  async registrations(eventId: string, page: { skip: number; take: number }) {
    const where = { eventId };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.eventRegistration.findMany({
        where,
        select: {
          id: true,
          attendedAt: true,
          createdAt: true,
          user: { select: { id: true, name: true, nrp: true } },
        },
        orderBy: { createdAt: 'asc' },
        ...page,
      }),
      this.prisma.eventRegistration.count({ where }),
    ]);
    return { data, total };
  }

  /**
   * US-20.3: one row per registration with the department of the person's active jabatan and the batch of
   * their approved Mahasiswa TC verification, for `attendanceRecap`.
   */
  async recapRows(eventId: string): Promise<RecapRow[]> {
    const rows = await this.prisma.eventRegistration.findMany({
      where: { eventId },
      select: {
        attendedAt: true,
        user: {
          select: {
            memberships: {
              where: { endedAt: null, period: { isActive: true } },
              select: { department: { select: { name: true } } },
              take: 1,
            },
            verifications: {
              where: { status: 'APPROVED' },
              select: { batchYear: true },
              take: 1,
            },
          },
        },
      },
    });
    return rows.map((r) => ({
      department: r.user.memberships[0]?.department?.name ?? null,
      batchYear: r.user.verifications[0]?.batchYear ?? null,
      attended: r.attendedAt !== null,
    }));
  }
}
