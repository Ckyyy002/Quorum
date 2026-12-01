import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { AuditRecorded } from '../common/audit.events';
import { paginated, skipTake } from '../common/pagination';
import { daysBefore, wibDay } from '../common/wib';
import { changes } from './domain/audit';
import type { ListAuditLogsQueryDto } from './dto/audit.dto';
import { AuditRepository } from './audit.repository';

/** US-12.1: writes an entry for every `audit.recorded` event and lists them for BPH and the Admin. */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly audit: AuditRepository) {}

  /**
   * Keeps only the fields that changed; an update that changed nothing is not written. A failure is logged
   * instead of failing the request that caused it (the change itself is already saved).
   */
  @OnEvent(AuditRecorded.event)
  async record(e: AuditRecorded): Promise<void> {
    const diff = changes(e.before, e.after);
    if (diff.before && diff.after && Object.keys(diff.after).length === 0) return;
    try {
      await this.audit.create({
        actorId: e.actorId,
        entity: e.entity,
        entityId: e.entityId,
        action: e.action,
        before: diff.before,
        after: diff.after,
      });
    } catch (err) {
      this.logger.error(
        `Audit entry for ${e.entity} ${e.entityId} failed: ${(err as Error).message}`,
      );
    }
  }

  async list(query: ListAuditLogsQueryDto) {
    const { data, total } = await this.audit.list(
      {
        actorId: query.actorId,
        entity: query.entity,
        entityId: query.entityId,
        from: query.from ? wibDay(query.from) : undefined,
        // `to` is inclusive: stop at the start of the next WIB day.
        before: query.to ? daysBefore(wibDay(query.to), -1) : undefined,
      },
      skipTake(query),
    );
    return paginated(data, total, query);
  }
}
