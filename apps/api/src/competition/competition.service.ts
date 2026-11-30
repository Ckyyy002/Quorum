import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { paginated, parseSort, skipTake } from '../common/pagination';
import { wibDay } from '../common/wib';
import { POSTER_FILES } from '../upload/domain/upload-rules';
import { UploadService } from '../upload/upload.service';
import { CompetitionRepository } from './competition.repository';
import { competitionStatus, deadlineProblem, statusRange } from './domain/competition';
import type {
  CreateCompetitionDto,
  ListCompetitionsQueryDto,
  UpdateCompetitionDto,
} from './dto/competition.dto';

/** US-17: Departemen RT posts competitions; every Mahasiswa TC browses them. */
@Injectable()
export class CompetitionService {
  constructor(
    private readonly competitions: CompetitionRepository,
    private readonly uploads: UploadService,
  ) {}

  /** US-17.1: 400 for a deadline that has already passed. */
  async create(userId: string, dto: CreateCompetitionDto, poster: Express.Multer.File | undefined) {
    const deadline = this.openDeadline(dto.registrationDeadline);
    const stored = await this.storePoster(poster, userId);
    try {
      const created = await this.competitions.create({
        ...dto,
        registrationDeadline: deadline,
        posterFileId: stored?.id ?? null,
        createdById: userId,
        updatedById: userId,
      });
      return withStatus(created);
    } catch (e) {
      // Without the row nothing points at the poster, so it is removed instead of left on disk.
      await this.uploads.remove(stored?.id);
      throw e;
    }
  }

  /** US-17.2: change any field; a new poster replaces (and deletes) the old one. */
  async update(
    id: string,
    userId: string,
    dto: UpdateCompetitionDto,
    poster: Express.Multer.File | undefined,
  ) {
    const current = await this.competitions.findPoster(id);
    if (!current) throw new NotFoundException('Competition not found');
    const deadline = dto.registrationDeadline
      ? this.openDeadline(dto.registrationDeadline)
      : undefined;
    const stored = await this.storePoster(poster, userId);
    const updated = await this.competitions.update(id, {
      ...dto,
      registrationDeadline: deadline,
      ...(stored && { posterFileId: stored.id }),
      updatedById: userId,
    });
    if (stored) await this.uploads.remove(current.posterFileId);
    return withStatus(updated);
  }

  /** US-17.2: 404 unknown, 409 archived already. */
  async archive(id: string, userId: string) {
    if (!(await this.competitions.findPoster(id))) {
      throw new NotFoundException('Competition not found');
    }
    if (!(await this.competitions.archive(id, userId))) {
      throw new ConflictException('The competition is archived already');
    }
    return this.detail(id);
  }

  /** US-17.3: nearest deadline first unless `?sort=registrationDeadline|createdAt:asc|desc`. */
  async list(query: ListCompetitionsQueryDto, now = new Date()) {
    const orderBy = parseSort(query.sort, ['registrationDeadline', 'createdAt'] as const, {
      registrationDeadline: 'asc',
    });
    if (!orderBy) throw new BadRequestException('sort must use registrationDeadline or createdAt');
    const deadline = [
      ...(query.status ? [statusRange(query.status, now)] : []),
      ...(query.deadlineFrom || query.deadlineTo
        ? [
            {
              gte: query.deadlineFrom ? wibDay(query.deadlineFrom) : undefined,
              lte: query.deadlineTo ? wibDay(query.deadlineTo) : undefined,
            },
          ]
        : []),
    ];
    const { data, total } = await this.competitions.list(
      {
        category: query.category,
        level: query.level,
        deadline,
        q: query.q,
        // US-17.2: archived ones leave the main list but a search still finds them.
        includeArchived: !!query.q,
      },
      skipTake(query),
      orderBy,
    );
    return paginated(
      data.map((c) => withStatus(c, now)),
      total,
      query,
    );
  }

  async detail(id: string) {
    const found = await this.competitions.findById(id);
    if (!found) throw new NotFoundException('Competition not found');
    return withStatus(found);
  }

  /** 404 for an unknown competition or one without a poster. */
  async poster(id: string) {
    const found = await this.competitions.findPoster(id);
    return this.uploads.open(found?.posterFileId);
  }

  private openDeadline(day: string): Date {
    const deadline = wibDay(day);
    const problem = deadlineProblem(deadline, new Date());
    if (problem) throw new BadRequestException(problem);
    return deadline;
  }

  private storePoster(file: Express.Multer.File | undefined, userId: string) {
    return file
      ? this.uploads.store(file, userId, { kind: 'POSTER', accept: POSTER_FILES })
      : Promise.resolve(null);
  }
}

/** The derived OPEN/CLOSED status every response carries (US-17.1). */
const withStatus = <T extends { registrationDeadline: Date }>(c: T, now = new Date()) => ({
  ...c,
  status: competitionStatus(c.registrationDeadline, now),
});
