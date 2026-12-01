import { Injectable } from '@nestjs/common';
import { isUniqueViolation } from '../common/prisma-errors';
import type { Prisma, ProgramRegistrationStatus, ProgramStatus } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { deleteProblem, registerProblem } from './domain/program';

const SESSION_SELECT = {
  id: true,
  title: true,
  startsAt: true,
  endsAt: true,
  place: true,
  attendanceOpen: true,
  _count: { select: { attendances: true } },
} satisfies Prisma.ProgramSessionSelect;

const PROGRAM_SELECT = {
  id: true,
  name: true,
  description: true,
  targetBatches: true,
  quota: true,
  registrationOpensAt: true,
  registrationClosesAt: true,
  passThreshold: true,
  selective: true,
  status: true,
  publishedAt: true,
  closedAt: true,
  createdAt: true,
  updatedAt: true,
  sessions: { select: SESSION_SELECT, orderBy: { startsAt: 'asc' } },
} satisfies Prisma.DevelopmentProgramSelect;

export type ProgramRow = Prisma.DevelopmentProgramGetPayload<{ select: typeof PROGRAM_SELECT }>;

export type ProgramWrite = Omit<
  Prisma.DevelopmentProgramUncheckedCreateInput,
  'id' | 'createdAt' | 'updatedAt' | 'status' | 'publishedAt' | 'closedAt'
>;

/** Registrations that hold a seat; a rejected one frees it. */
const HOLDS_SEAT: ProgramRegistrationStatus[] = ['PENDING', 'ACCEPTED'];

/** Why a registration or delete did not happen, so the service picks the status code. */
export type WriteResult = { ok: true } | { ok: false; problem: string };

/** US-15 programs, their sessions, registrations and attendance. */
@Injectable()
export class ProgramRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(data: ProgramWrite) {
    return this.prisma.developmentProgram.create({ data, select: PROGRAM_SELECT });
  }

  update(id: string, data: Prisma.DevelopmentProgramUncheckedUpdateInput) {
    return this.prisma.developmentProgram.update({ where: { id }, data, select: PROGRAM_SELECT });
  }

  findById(id: string) {
    return this.prisma.developmentProgram.findUnique({ where: { id }, select: PROGRAM_SELECT });
  }

  /** The facts the writes decide on. `taken` = registrations holding a seat. */
  async findState(id: string) {
    const p = await this.prisma.developmentProgram.findUnique({
      where: { id },
      select: {
        status: true,
        targetBatches: true,
        quota: true,
        registrationOpensAt: true,
        registrationClosesAt: true,
        passThreshold: true,
        selective: true,
      },
    });
    if (!p) return null;
    const taken = await this.prisma.programRegistration.count({
      where: { programId: id, status: { in: HOLDS_SEAT } },
    });
    return { ...p, taken };
  }

  async list(
    filter: { includeDrafts: boolean; status?: ProgramStatus; q?: string },
    page: { skip: number; take: number },
  ) {
    const where: Prisma.DevelopmentProgramWhereInput = {
      status: filter.status ?? (filter.includeDrafts ? undefined : { not: 'DRAFT' }),
      ...(filter.q && { name: { contains: filter.q, mode: 'insensitive' } }),
    };
    // A non-SRD member asking for drafts gets none rather than an error.
    if (!filter.includeDrafts && filter.status === 'DRAFT') where.id = { in: [] };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.developmentProgram.findMany({
        where,
        select: PROGRAM_SELECT,
        orderBy: [{ registrationOpensAt: 'desc' }, { createdAt: 'desc' }],
        ...page,
      }),
      this.prisma.developmentProgram.count({ where }),
    ]);
    return { data, total };
  }

  /** Moves the status only from `from`; false when it is not there (any more). */
  async move(id: string, from: ProgramStatus, to: ProgramStatus, userId: string) {
    const stamp = to === 'PUBLISHED' ? { publishedAt: new Date() } : { closedAt: new Date() };
    const { count } = await this.prisma.developmentProgram.updateMany({
      where: { id, status: from },
      data: { status: to, ...stamp, updatedById: userId },
    });
    return count > 0;
  }

  /**
   * US-15.1: deletes a program nobody registered for. Locks the row like `register`, so a registration cannot
   * slip in between the count and the delete.
   */
  delete(id: string): Promise<WriteResult> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "DevelopmentProgram" WHERE id = ${id} FOR UPDATE`;
      const problem = deleteProblem(
        await tx.programRegistration.count({ where: { programId: id } }),
      );
      if (problem) return { ok: false, problem };
      await tx.developmentProgram.delete({ where: { id } });
      return { ok: true };
    });
  }

  createSession(data: Prisma.ProgramSessionUncheckedCreateInput) {
    return this.prisma.programSession.create({ data, select: SESSION_SELECT });
  }

  updateSession(id: string, data: Prisma.ProgramSessionUncheckedUpdateInput) {
    return this.prisma.programSession.update({ where: { id }, data, select: SESSION_SELECT });
  }

  /** Includes the QR secret, which is never returned to clients. */
  findSessionState(id: string) {
    return this.prisma.programSession.findUnique({
      where: { id },
      select: {
        programId: true,
        startsAt: true,
        endsAt: true,
        attendanceOpen: true,
        qrSecret: true,
        program: { select: { status: true } },
      },
    });
  }

  /** End times of every session, for `passStatus`. */
  async sessionEnds(programId: string): Promise<Date[]> {
    const rows = await this.prisma.programSession.findMany({
      where: { programId },
      select: { endsAt: true },
    });
    return rows.map((r) => r.endsAt);
  }

  /** The batch of the user's approved Mahasiswa TC verification, or null (functionaries may have none). */
  async batchOf(userId: string): Promise<number | null> {
    const v = await this.prisma.studentVerification.findFirst({
      where: { userId, status: 'APPROVED' },
      select: { batchYear: true },
    });
    return v?.batchYear ?? null;
  }

  /** Who to email the registration confirmation to. */
  contactOf(userId: string) {
    return this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { id: true, name: true, email: true },
    });
  }

  findRegistration(programId: string, userId: string) {
    return this.prisma.programRegistration.findUnique({
      where: { programId_userId: { programId, userId } },
      select: {
        id: true,
        status: true,
        createdAt: true,
        decidedAt: true,
        attendances: { select: { sessionId: true, checkedInAt: true } },
      },
    });
  }

  /**
   * US-15.2: locks the program row (`FOR UPDATE`) so two people cannot take the last seat at once, then checks
   * the window and quota against the count inside the lock and inserts the registration.
   */
  register(
    programId: string,
    userId: string,
    status: ProgramRegistrationStatus,
    now: Date,
  ): Promise<WriteResult> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "DevelopmentProgram" WHERE id = ${programId} FOR UPDATE`;
      const program = await tx.developmentProgram.findUniqueOrThrow({
        where: { id: programId },
        select: {
          status: true,
          registrationOpensAt: true,
          registrationClosesAt: true,
          quota: true,
        },
      });
      if ((await tx.programRegistration.count({ where: { programId, userId } })) > 0) {
        return { ok: false, problem: 'You are registered already' };
      }
      const taken = await tx.programRegistration.count({
        where: { programId, status: { in: HOLDS_SEAT } },
      });
      const problem = registerProblem(program, taken, now);
      if (problem) return { ok: false, problem };
      await tx.programRegistration.create({ data: { programId, userId, status } });
      return { ok: true };
    });
  }

  async cancel(programId: string, userId: string): Promise<void> {
    await this.prisma.programRegistration.deleteMany({ where: { programId, userId } });
  }

  /** What a decision needs, plus the participant to email. */
  findRegistrationState(id: string) {
    return this.prisma.programRegistration.findUnique({
      where: { id },
      select: {
        status: true,
        programId: true,
        program: { select: { name: true, selective: true } },
        user: { select: { id: true, name: true, email: true } },
      },
    });
  }

  /** Only a PENDING registration is decided; false when someone decided it first. */
  async decide(id: string, status: 'ACCEPTED' | 'REJECTED'): Promise<boolean> {
    const { count } = await this.prisma.programRegistration.updateMany({
      where: { id, status: 'PENDING' },
      data: { status, decidedAt: new Date() },
    });
    return count > 0;
  }

  async registrations(programId: string, page: { skip: number; take: number }) {
    const where = { programId };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.programRegistration.findMany({
        where,
        select: {
          id: true,
          status: true,
          createdAt: true,
          decidedAt: true,
          user: { select: { id: true, name: true, nrp: true } },
          _count: { select: { attendances: true } },
        },
        orderBy: { createdAt: 'asc' },
        ...page,
      }),
      this.prisma.programRegistration.count({ where }),
    ]);
    return { data, total };
  }

  /** Records the check-in; false when this participant already checked in to the session. */
  async markAttended(sessionId: string, registrationId: string): Promise<boolean> {
    try {
      await this.prisma.sessionAttendance.create({ data: { sessionId, registrationId } });
      return true;
    } catch (e) {
      if (isUniqueViolation(e)) return false;
      throw e;
    }
  }
}
