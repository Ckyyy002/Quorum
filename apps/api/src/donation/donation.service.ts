import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { paginated, skipTake, type PaginationQueryDto } from '../common/pagination';
import { wibDay, wibYmd } from '../common/wib';
import { can } from '../policy/domain/policy';
import { PolicyService } from '../policy/policy.service';
import { DONATION_PROOF_FILES, IMAGE_FILES, SPJ_FILES } from '../upload/domain/upload-rules';
import { UploadService } from '../upload/upload.service';
import {
  decideProblem,
  donateProblem,
  periodProblem,
  publicName,
  transferProblem,
  transparency,
} from './domain/donation';
import type {
  CreateDisbursementDto,
  CreateDonationDto,
  CreateDriveDto,
  DonationDecisionDto,
  ListDonationsQueryDto,
  ListDrivesQueryDto,
  UpdateDriveDto,
} from './dto/donation.dto';
import { DonationDecided } from './donation.events';
import { DonationRepository, type DonationRow } from './donation.repository';

/** SSD never learns who an anonymous donor is: the account is dropped and the name reads "Anonim". */
const forSsd = ({ donor, ...d }: DonationRow) => ({
  ...d,
  displayName: publicName(d),
  donor: d.anonymous ? null : donor,
});

/**
 * US-22: the Kadep/Sekdep SSD runs donation drives and disbursements, Mahasiswa TC report donations with a
 * transfer proof, SSD verifies them, and everyone reads the transparency report. Only VERIFIED donations count.
 */
@Injectable()
export class DonationService {
  constructor(
    private readonly donations: DonationRepository,
    private readonly uploads: UploadService,
    private readonly policy: PolicyService,
    private readonly events: EventEmitter2,
  ) {}

  async createDrive(userId: string, dto: CreateDriveDto, poster?: Express.Multer.File) {
    const period = this.period(dto.startsOn, dto.endsOn);
    const stored = await this.storePoster(poster, userId);
    try {
      return await this.donations.createDrive({
        ...dto,
        ...period,
        posterFileId: stored?.id ?? null,
        createdById: userId,
        updatedById: userId,
      });
    } catch (e) {
      await this.uploads.remove(stored?.id);
      throw e;
    }
  }

  /** US-22.1: a closed drive is final (409); the merged period is checked as a whole. */
  async updateDrive(id: string, userId: string, dto: UpdateDriveDto, poster?: Express.Multer.File) {
    const current = await this.mustFindDrive(id);
    if (current.status === 'CLOSED') throw new ConflictException('A closed drive is final');
    const period =
      dto.startsOn || dto.endsOn
        ? this.period(
            dto.startsOn ?? wibYmd(current.startsOn),
            dto.endsOn ?? wibYmd(current.endsOn),
          )
        : {};
    const stored = await this.storePoster(poster, userId);
    const updated = await this.donations.updateDrive(id, {
      ...dto,
      ...period,
      ...(stored && { posterFileId: stored.id }),
      updatedById: userId,
    });
    if (stored) await this.uploads.remove(current.posterFileId);
    return updated;
  }

  async closeDrive(id: string, userId: string) {
    await this.mustFindDrive(id);
    if (!(await this.donations.close(id, userId))) {
      throw new ConflictException('The drive is closed already');
    }
    return this.drive(id);
  }

  async listDrives(query: ListDrivesQueryDto) {
    const { data, total } = await this.donations.listDrives(query, skipTake(query));
    return paginated(
      data.map(({ verified, ...d }) => ({
        ...d,
        ...transparency({ target: d.target, verified, disbursed: 0 }),
      })),
      total,
      query,
    );
  }

  /** The drive with its transparency totals (US-22.5). */
  async drive(id: string) {
    const found = await this.donations.findDrive(id);
    if (!found) throw new NotFoundException('Donation drive not found');
    const totals = await this.donations.totals(id);
    return { ...found, ...transparency({ target: found.target, ...totals }) };
  }

  async poster(id: string) {
    return this.uploads.open((await this.donations.findDriveState(id))?.posterFileId);
  }

  /** US-22.2: 400 no proof / future transfer / bad file, 404 unknown drive, 409 closed or outside the period. */
  async donate(
    userId: string,
    driveId: string,
    dto: CreateDonationDto,
    file: Express.Multer.File | undefined,
  ) {
    if (!file) throw new BadRequestException('Attach the transfer proof');
    const drive = await this.mustFindDrive(driveId);
    const now = new Date();
    const problem = donateProblem(drive, now);
    if (problem) throw new ConflictException(problem);
    const transferredOn = wibDay(dto.transferredOn);
    const late = transferProblem(transferredOn, now);
    if (late) throw new BadRequestException(late);
    const stored = await this.uploads.store(file, userId, {
      kind: 'DONATION_PROOF',
      accept: DONATION_PROOF_FILES,
    });
    const anonymous = dto.anonymous ?? false;
    try {
      return forSsd(
        await this.donations.createDonation({
          driveId,
          donorId: userId,
          anonymous,
          displayName: anonymous ? null : (dto.displayName ?? null),
          amount: dto.amount,
          transferredOn,
          proofFileId: stored.id,
        }),
      );
    } catch (e) {
      await this.uploads.remove(stored.id);
      throw e;
    }
  }

  /** US-22.3: SSD's verification queue (oldest first); anonymous donors stay unnamed. */
  async listDonations(driveId: string, query: ListDonationsQueryDto) {
    await this.mustFindDrive(driveId);
    const { data, total } = await this.donations.listDonations(
      driveId,
      query.status,
      skipTake(query),
    );
    return paginated(data.map(forSsd), total, query);
  }

  /** "Donasiku": every donation I reported, whatever its status, with SSD's reason when rejected. */
  async myDonations(userId: string, query: PaginationQueryDto) {
    const { data, total } = await this.donations.myDonations(userId, skipTake(query));
    return paginated(data, total, query);
  }

  /** US-22.3: 404 unknown, 409 decided already, 400 rejection without a reason; the donor is emailed. */
  async decide(id: string, userId: string, dto: DonationDecisionDto) {
    const current = await this.donations.findDonationState(id);
    if (!current) throw new NotFoundException('Donation not found');
    const problem = decideProblem(current.status, dto.status, dto.reason);
    if (problem) throw new HttpException(problem.message, problem.status);
    const reason = dto.status === 'REJECTED' ? (dto.reason ?? null) : null;
    if (!(await this.donations.decide(id, dto.status, reason, userId))) {
      throw new ConflictException('This donation is decided already');
    }
    this.events.emit(
      DonationDecided.event,
      new DonationDecided(
        current.driveId,
        current.drive.title,
        current.amount,
        dto.status,
        reason,
        { userId: current.donor.id, name: current.donor.name, email: current.donor.email },
      ),
    );
    return { id, status: dto.status, reason };
  }

  /** A transfer proof is private: only SSD and the donor download it (403 for everyone else). */
  async donationProof(id: string, userId: string) {
    const donation = await this.donations.findDonationState(id);
    if (!donation) throw new NotFoundException('Donation not found');
    const isSsd = can(await this.policy.actorFor(userId), 'donation:verify');
    if (!isSsd && donation.donorId !== userId) {
      throw new ForbiddenException('Only SSD and the donor can see a transfer proof');
    }
    return this.uploads.open(donation.proofFileId);
  }

  /** US-22.4: 400 no proof, 404 unknown drive, 409 more than the verified donations left (checked under a lock). */
  async disburse(
    driveId: string,
    userId: string,
    dto: CreateDisbursementDto,
    file: Express.Multer.File | undefined,
  ) {
    if (!file) throw new BadRequestException('Attach the disbursement proof');
    await this.mustFindDrive(driveId);
    const stored = await this.uploads.store(file, userId, {
      kind: 'DISBURSEMENT_PROOF',
      accept: SPJ_FILES,
    });
    const result = await this.donations
      .createDisbursement({
        driveId,
        disbursedOn: wibDay(dto.disbursedOn),
        recipient: dto.recipient,
        amount: dto.amount,
        description: dto.description,
        proofFileId: stored.id,
        createdById: userId,
      })
      .catch(async (e: unknown) => {
        await this.uploads.remove(stored.id);
        throw e;
      });
    if (!result.ok) {
      await this.uploads.remove(stored.id);
      throw new ConflictException(result.problem);
    }
    return result.value;
  }

  /**
   * US-22.5: totals, the verified donations (name or "Anonim", amount, date) and every disbursement with its
   * proof. Donor transfer proofs and accounts are never part of it.
   */
  async report(driveId: string, query: PaginationQueryDto) {
    const drive = await this.drive(driveId);
    const [donations, disbursements] = await Promise.all([
      this.donations.verifiedDonations(driveId, skipTake(query)),
      this.donations.disbursements(driveId),
    ]);
    return {
      drive,
      donations: paginated(
        donations.data.map((d) => ({
          id: d.id,
          name: publicName(d),
          amount: d.amount,
          transferredOn: d.transferredOn,
        })),
        donations.total,
        query,
      ),
      disbursements,
    };
  }

  /** Disbursement proofs are part of the public report. */
  async disbursementProof(id: string) {
    return this.uploads.open((await this.donations.findDisbursementProof(id))?.proofFileId);
  }

  private async mustFindDrive(id: string) {
    const drive = await this.donations.findDriveState(id);
    if (!drive) throw new NotFoundException('Donation drive not found');
    return drive;
  }

  private period(startsOn: string, endsOn: string) {
    const period = { startsOn: wibDay(startsOn), endsOn: wibDay(endsOn) };
    const problem = periodProblem(period.startsOn, period.endsOn);
    if (problem) throw new BadRequestException(problem);
    return period;
  }

  private storePoster(file: Express.Multer.File | undefined, userId: string) {
    return file
      ? this.uploads.store(file, userId, { kind: 'POSTER', accept: IMAGE_FILES })
      : Promise.resolve(null);
  }
}
