/** US-12.1: the entities the audit log covers (decided by the user: proker, tasks, documents). */
export type AuditEntity = 'PROKER' | 'TASK' | 'DOCUMENT';

/**
 * US-12.1: a change worth auditing. Services emit it with whole snapshots; the audit module keeps only the fields
 * that changed. It lives in `common` so the proker, task and document modules never import the audit module.
 */
export class AuditRecorded {
  static readonly event = 'audit.recorded';
  constructor(
    readonly actorId: string,
    readonly entity: AuditEntity,
    readonly entityId: string,
    readonly action: string,
    readonly before: object | null,
    readonly after: object | null,
  ) {}
}
