import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { AuditRecorded } from '../common/audit.events';
import { paginated, parseSort, skipTake } from '../common/pagination';
import { dayHasPassed, wibDay } from '../common/wib';
import { hasEvidence } from '../upload/domain/upload-rules';
import type { EvidenceDto } from '../upload/evidence.dto';
import { UploadService } from '../upload/upload.service';
import { canMoveTask, isTaskOverdue, type TaskStatus } from './domain/task-rules';
import type {
  ChangeTaskStatusDto,
  CreateTaskDto,
  ListProkerTasksQueryDto,
  MyTasksQueryDto,
  UpdateTaskDto,
} from './dto/task.dto';
import { TaskAssigned, TaskChanged } from './task.events';
import { TaskRepository } from './task.repository';

/** Every response carries `isOverdue`, computed now rather than stored (US-4.5 AC2). */
const withOverdue = <T extends { status: TaskStatus; deadline: Date | null }>(
  task: T,
  now: Date,
) => ({
  ...task,
  isOverdue: isTaskOverdue(task, now),
});

@Injectable()
export class TaskService {
  constructor(
    private readonly tasks: TaskRepository,
    private readonly events: EventEmitter2,
    private readonly uploads: UploadService,
  ) {}

  /** US-4.4: the proker's board. The guard already proved the proker exists and may be viewed. */
  async listForProker(prokerId: string, query: ListProkerTasksQueryDto) {
    const sort = parseSort(query.sort, ['deadline', 'createdAt', 'title'] as const, {
      deadline: 'asc',
    });
    if (!sort) throw new BadRequestException('sort must use deadline, createdAt or title');
    const { data, total } = await this.tasks.listForProker(prokerId, query, skipTake(query), [
      sort,
      { createdAt: 'asc' },
    ]);
    const now = new Date();
    return paginated(
      data.map((t) => withOverdue(t, now)),
      total,
      query,
    );
  }

  /** US-4.5: my tasks, nearest deadline first. */
  async mine(userId: string, query: MyTasksQueryDto) {
    const { data, total } = await this.tasks.listForUser(
      userId,
      {
        ...query,
        deadlineFrom: query.deadlineFrom ? wibDay(query.deadlineFrom) : undefined,
        deadlineTo: query.deadlineTo ? wibDay(query.deadlineTo) : undefined,
      },
      skipTake(query),
    );
    const now = new Date();
    return paginated(
      data.map((t) => withOverdue(t, now)),
      total,
      query,
    );
  }

  /** US-4.1. The guard already checked the caller runs this proker in the active period. */
  async create(prokerId: string, dto: CreateTaskDto, userId: string) {
    const { departmentId } = await this.tasks.findProkerDepartment(prokerId);
    await this.checkAssignee(dto.assigneeMembershipId, departmentId);
    const task = await this.tasks.create({
      ...dto,
      deadline: this.futureDeadline(dto.deadline),
      source: 'PROKER',
      prokerId,
      createdById: userId,
      updatedById: userId,
    });
    this.events.emit(TaskAssigned.event, new TaskAssigned(task.id, dto.assigneeMembershipId));
    await this.audit(userId, task.id, 'CREATE', null);
    this.events.emit(TaskChanged.event, new TaskChanged(prokerId, task.id, 'CREATE'));
    return withOverdue(task, new Date());
  }

  /** US-4.2: edit and reassign; only a changed deadline must be in the future. */
  async update(id: string, dto: UpdateTaskDto, userId: string) {
    const current = await this.mustFind(id);
    const before = await this.tasks.snapshot(id);
    const newAssignee =
      dto.assigneeMembershipId !== current.assigneeMembershipId
        ? dto.assigneeMembershipId
        : undefined;
    if (newAssignee && current.proker) {
      await this.checkAssignee(newAssignee, current.proker.departmentId);
    }
    const task = await this.tasks.update(id, {
      ...dto,
      deadline: dto.deadline ? this.futureDeadline(dto.deadline) : undefined,
      updatedById: userId,
    });
    if (newAssignee) this.events.emit(TaskAssigned.event, new TaskAssigned(id, newAssignee));
    await this.audit(userId, id, 'UPDATE', before);
    this.changed(current.prokerId, id, 'UPDATE');
    return withOverdue(task, new Date());
  }

  async remove(id: string, userId: string): Promise<void> {
    const current = await this.mustFind(id);
    const before = await this.tasks.snapshot(id);
    await this.tasks.delete(id);
    // Tasks are hard-deleted, so the entry is the only trace left of what the task was.
    this.events.emit(
      AuditRecorded.event,
      new AuditRecorded(userId, 'TASK', id, 'DELETE', before, null),
    );
    this.changed(current.prokerId, id, 'DELETE');
    await this.uploads.remove(current.evidenceFileId);
  }

  /**
   * Sets the link and/or replaces the file that proves the task is done. Either one is enough; a new file
   * replaces the old one, whose bytes are removed after the task points at the new file.
   */
  async setEvidence(
    id: string,
    dto: EvidenceDto,
    file: Express.Multer.File | undefined,
    userId: string,
  ) {
    if (!file && dto.evidenceUrl === undefined) {
      throw new BadRequestException('Send a link (evidenceUrl) or a file');
    }
    const current = await this.mustFind(id);
    const stored = file ? await this.uploads.storeEvidence(file, userId) : undefined;
    const task = await this.tasks.update(id, {
      evidenceUrl: dto.evidenceUrl,
      evidenceFileId: stored?.id,
      updatedById: userId,
    });
    if (stored) await this.uploads.remove(current.evidenceFileId);
    return withOverdue(task, new Date());
  }

  async evidenceFile(id: string) {
    const current = await this.mustFind(id);
    return this.uploads.open(current.evidenceFileId);
  }

  /** US-4.3: one step at a time; DONE records when, reopening clears it. */
  async changeStatus(id: string, dto: ChangeTaskStatusDto, userId: string) {
    const current = await this.mustFind(id);
    if (!canMoveTask(current.status, dto.status)) {
      throw new BadRequestException(`Cannot move a task from ${current.status} to ${dto.status}`);
    }
    if (dto.status === 'DONE' && !hasEvidence(current)) {
      throw new BadRequestException(
        'Add a link or a file as evidence before marking the task DONE',
      );
    }
    const before = await this.tasks.snapshot(id);
    const task = await this.tasks.update(id, {
      status: dto.status,
      completedAt: dto.status === 'DONE' ? new Date() : null,
      updatedById: userId,
    });
    await this.audit(userId, id, 'STATUS', before);
    this.changed(current.prokerId, id, 'STATUS');
    return withOverdue(task, new Date());
  }

  /** US-4.1 AC2: the assignee must be an active member of the proker's department. */
  private async checkAssignee(membershipId: string, departmentId: string) {
    const m = await this.tasks.findMembership(membershipId);
    if (!m) throw new NotFoundException('Membership not found');
    if (m.endedAt || m.departmentId !== departmentId) {
      throw new BadRequestException('The assignee must be an active member of the department');
    }
  }

  /** US-4.1 AC1: a deadline day that has already ended is in the past; today is still fine. */
  private futureDeadline(day: string): Date {
    const deadline = wibDay(day);
    if (dayHasPassed(deadline, new Date())) {
      throw new BadRequestException('deadline must not be in the past');
    }
    return deadline;
  }

  /** US-11.1: meeting next-action tasks have no proker board, so only proker tasks are broadcast. */
  private changed(prokerId: string | null, taskId: string, action: TaskChanged['action']) {
    if (prokerId) this.events.emit(TaskChanged.event, new TaskChanged(prokerId, taskId, action));
  }

  /** US-12.1: emits the change from `before` to the row as it is now. */
  private async audit(userId: string, id: string, action: string, before: object | null) {
    const after = await this.tasks.snapshot(id);
    this.events.emit(
      AuditRecorded.event,
      new AuditRecorded(userId, 'TASK', id, action, before, after),
    );
  }

  private async mustFind(id: string) {
    const task = await this.tasks.findForWrite(id);
    // The guard loads the same row first, so this only fires if it was deleted in between.
    if (!task) throw new NotFoundException('Task not found');
    return task;
  }
}
