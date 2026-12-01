import { Injectable } from '@nestjs/common';
import type { DonationStatus, DriveStatus, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { EVIDENCE_FILE_SELECT } from '../upload/upload.repository';
import { disburseProblem } from './domain/donation';

const DRIVE_SELECT = {
  id: true,
  title: true,
  description: true,
  target: true,
  startsOn: true,
  endsOn: true,
  officialAccount: true,
  status: true,
  closedAt: true,
  createdAt: true,
  updatedAt: true,
  poster: { select: EVIDENCE_FILE_SELECT },
} satisfies Prisma.DonationDriveSelect;

/** What SSD sees when verifying. The donor is joined so the service can drop it for anonymous donations. */
const DONATION_SELECT = {
  id: true,
  amount: true,
  transferredOn: true,
  anonymous: true,
  displayName: true,
  status: true,
  reason: true,
  decidedAt: true,
  createdAt: true,
  proof: { select: EVIDENCE_FILE_SELECT },
  donor: { select: { id: true, name: true } },
} satisfies Prisma.DonationSelect;

export type DonationRow = Prisma.DonationGetPayload<{ select: typeof DONATION_SELECT }>;

const DISBURSEMENT_SELECT = {
  id: true,
  disbursedOn: true,
  recipient: true,
  amount: true,
  description: true,
  createdAt: true,
  proof: { select: EVIDENCE_FILE_SELECT },
} satisfies Prisma.DisbursementSelect;

export type DriveWrite = Omit<
  Prisma.DonationDriveUncheckedCreateInput,
  'id' | 'createdAt' | 'updatedAt' | 'status' | 'closedAt'
>;

type Page = { skip: number; take: number };

/** Why a disbursement did not happen, so the service answers 409. */
export type WriteResult<T> = { ok: true; value: T } | { ok: false; problem: string };

/** US-22 drives, donations and disbursements. Totals are summed here, never stored. */
@Injectable()
export class DonationRepository {
  constructor(private readonly prisma: PrismaService) {}

  createDrive(data: DriveWrite) {
    return this.prisma.donationDrive.create({ data, select: DRIVE_SELECT });
  }

  updateDrive(id: string, data: Prisma.DonationDriveUncheckedUpdateInput) {
    return this.prisma.donationDrive.update({ where: { id }, data, select: DRIVE_SELECT });
  }

  findDrive(id: string) {
    return this.prisma.donationDrive.findUnique({ where: { id }, select: DRIVE_SELECT });
  }

  findDriveState(id: string) {
    return this.prisma.donationDrive.findUnique({
      where: { id },
      select: { title: true, status: true, startsOn: true, endsOn: true, posterFileId: true },
    });
  }

  /** False when it was closed already (or meanwhile). */
  async close(id: string, userId: string): Promise<boolean> {
    const { count } = await this.prisma.donationDrive.updateMany({
      where: { id, status: 'OPEN' },
      data: { status: 'CLOSED', closedAt: new Date(), updatedById: userId },
    });
    return count > 0;
  }

  /** Newest first; each drive carries its verified total for the progress bar. */
  async listDrives(filter: { status?: DriveStatus; q?: string }, page: Page) {
    const where: Prisma.DonationDriveWhereInput = {
      status: filter.status,
      ...(filter.q && { title: { contains: filter.q, mode: 'insensitive' } }),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.donationDrive.findMany({
        where,
        select: DRIVE_SELECT,
        orderBy: [{ startsOn: 'desc' }, { createdAt: 'desc' }],
        ...page,
      }),
      this.prisma.donationDrive.count({ where }),
    ]);
    const sums = await this.prisma.donation.groupBy({
      by: ['driveId'],
      where: { driveId: { in: data.map((d) => d.id) }, status: 'VERIFIED' },
      _sum: { amount: true },
    });
    const verified = new Map(sums.map((s) => [s.driveId, s._sum.amount ?? 0]));
    return { data: data.map((d) => ({ ...d, verified: verified.get(d.id) ?? 0 })), total };
  }

  /** Sum of VERIFIED donations and of disbursements, for the report and the disbursement cap. */
  async totals(driveId: string, tx: Prisma.TransactionClient = this.prisma) {
    const [verified, disbursed] = await Promise.all([
      tx.donation.aggregate({
        where: { driveId, status: 'VERIFIED' },
        _sum: { amount: true },
      }),
      tx.disbursement.aggregate({ where: { driveId }, _sum: { amount: true } }),
    ]);
    return { verified: verified._sum.amount ?? 0, disbursed: disbursed._sum.amount ?? 0 };
  }

  createDonation(data: Prisma.DonationUncheckedCreateInput) {
    return this.prisma.donation.create({ data, select: DONATION_SELECT });
  }

  async listDonations(driveId: string, status: DonationStatus | undefined, page: Page) {
    const where: Prisma.DonationWhereInput = { driveId, status };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.donation.findMany({
        where,
        select: DONATION_SELECT,
        orderBy: { createdAt: 'asc' },
        ...page,
      }),
      this.prisma.donation.count({ where }),
    ]);
    return { data, total };
  }

  async myDonations(donorId: string, page: Page) {
    const where = { donorId };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.donation.findMany({
        where,
        select: { ...DONATION_SELECT, drive: { select: { id: true, title: true } } },
        orderBy: { createdAt: 'desc' },
        ...page,
      }),
      this.prisma.donation.count({ where }),
    ]);
    return { data, total };
  }

  /** What a decision or a proof download needs, plus the donor to email. */
  findDonationState(id: string) {
    return this.prisma.donation.findUnique({
      where: { id },
      select: {
        status: true,
        driveId: true,
        donorId: true,
        amount: true,
        proofFileId: true,
        drive: { select: { title: true } },
        donor: { select: { id: true, name: true, email: true } },
      },
    });
  }

  /** Only a PENDING donation is decided; false when someone decided it first. */
  async decide(
    id: string,
    status: 'VERIFIED' | 'REJECTED',
    reason: string | null,
    userId: string,
  ): Promise<boolean> {
    const { count } = await this.prisma.donation.updateMany({
      where: { id, status: 'PENDING' },
      data: { status, reason, decidedById: userId, decidedAt: new Date() },
    });
    return count > 0;
  }

  /**
   * US-22.4: locks the drive row (`FOR UPDATE`) so two disbursements recorded at once cannot both fit a balance
   * that only one of them fits, then checks the cap inside the lock.
   */
  createDisbursement(
    data: Prisma.DisbursementUncheckedCreateInput,
  ): Promise<WriteResult<Prisma.DisbursementGetPayload<{ select: typeof DISBURSEMENT_SELECT }>>> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "DonationDrive" WHERE id = ${data.driveId} FOR UPDATE`;
      const { verified, disbursed } = await this.totals(data.driveId, tx);
      const problem = disburseProblem(verified, disbursed, data.amount);
      if (problem) return { ok: false, problem };
      return {
        ok: true,
        value: await tx.disbursement.create({ data, select: DISBURSEMENT_SELECT }),
      };
    });
  }

  disbursements(driveId: string) {
    return this.prisma.disbursement.findMany({
      where: { driveId },
      select: DISBURSEMENT_SELECT,
      orderBy: { disbursedOn: 'asc' },
    });
  }

  findDisbursementProof(id: string) {
    return this.prisma.disbursement.findUnique({ where: { id }, select: { proofFileId: true } });
  }

  /** US-22.5: verified donations for the public list; never the proof or the donor account. */
  async verifiedDonations(driveId: string, page: Page) {
    const where: Prisma.DonationWhereInput = { driveId, status: 'VERIFIED' };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.donation.findMany({
        where,
        select: {
          id: true,
          anonymous: true,
          displayName: true,
          amount: true,
          transferredOn: true,
        },
        orderBy: { transferredOn: 'desc' },
        ...page,
      }),
      this.prisma.donation.count({ where }),
    ]);
    return { data, total };
  }
}
