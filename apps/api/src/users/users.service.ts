import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { paginated, PaginationQueryDto, parseSort, skipTake } from '../common/pagination';
import { MembershipsService } from '../org/memberships.service';
import { AVATAR_FILES } from '../upload/domain/upload-rules';
import { UploadService } from '../upload/upload.service';
import { type AccountProblem, deactivateProblem, reactivateProblem } from './domain/account-status';
import { isMahasiswaTc } from './domain/verification';
import type { UpdateMeDto } from './dto/update-me.dto';
import { type PublicUser, UsersRepository } from './users.repository';
import { VerificationRepository } from './verification.repository';

@Injectable()
export class UsersService {
  constructor(
    private readonly users: UsersRepository,
    private readonly memberships: MembershipsService,
    private readonly uploads: UploadService,
    private readonly verifications: VerificationRepository,
  ) {}

  async getProfile(userId: string): Promise<PublicUser> {
    const user = await this.users.findById(userId);
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  /**
   * Profile plus the active membership; `membership: null` means a Guest in the active period. `isMahasiswaTc`
   * (US-14): a functionary, or a student the Admin verified.
   */
  async getMe(userId: string) {
    const user = await this.getProfile(userId);
    const [membership, approved] = await Promise.all([
      this.memberships.me(userId),
      this.verifications.isApproved(userId),
    ]);
    return { ...user, membership, isMahasiswaTc: isMahasiswaTc(membership !== null, approved) };
  }

  /** US-1.5 AC1: name and NRP; 409 when the NRP belongs to someone else. */
  async updateMe(userId: string, dto: UpdateMeDto) {
    const updated = await this.users.update(userId, dto);
    if (!updated) throw new ConflictException('This NRP is already registered');
    return this.getMe(userId);
  }

  /**
   * US-1.5 AC2: the new picture is stored and linked first; the old file is removed only after that, so a
   * failed upload never leaves the user without their previous avatar.
   */
  async setAvatar(userId: string, file: Express.Multer.File | undefined) {
    if (!file) throw new BadRequestException('Choose an image file');
    const old = (await this.getProfile(userId)).avatarFileId;
    const stored = await this.uploads.store(file, userId, { kind: 'AVATAR', accept: AVATAR_FILES });
    await this.users.update(userId, { avatarFileId: stored.id });
    await this.uploads.remove(old);
    return this.getMe(userId);
  }

  /** 404 for an unknown user or one without a picture. */
  async avatar(userId: string) {
    const user = await this.users.findById(userId);
    return this.uploads.open(user?.avatarFileId);
  }

  /** US-2.10: 404 unknown, 400 yourself, 409 already inactive. */
  async deactivate(id: string, adminId: string): Promise<PublicUser> {
    this.throwFor(deactivateProblem(adminId, await this.getProfile(id)));
    return this.users.deactivate(id);
  }

  async reactivate(id: string): Promise<PublicUser> {
    this.throwFor(reactivateProblem(await this.getProfile(id)));
    return this.users.reactivate(id);
  }

  private throwFor(problem: AccountProblem | null): void {
    if (problem === 'SELF') throw new BadRequestException('You cannot deactivate your own account');
    if (problem === 'ALREADY') throw new ConflictException('The account already has this status');
  }

  /** A–Z by name unless `?sort=name|createdAt:asc|desc` asks otherwise (rule 10). */
  async search(query: PaginationQueryDto) {
    const orderBy = parseSort(query.sort, ['name', 'createdAt'] as const, { name: 'asc' });
    if (!orderBy) throw new BadRequestException('sort must use name or createdAt');
    const { data, total } = await this.users.search(query.q, skipTake(query), orderBy);
    return paginated(data, total, query);
  }
}
