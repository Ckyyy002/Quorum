import type { DesignStatus } from './domain/design';

type Person = { userId: string; name: string; email: string };

/**
 * US-23.2: a design request moved. The notification module emails the requester when CMI moved it, and the
 * designer when the requester approved it or asked for a revision.
 */
export class DesignStatusChanged {
  static readonly event = 'design.status-changed';
  constructor(
    readonly requestId: string,
    readonly prokerId: string,
    readonly prokerName: string,
    readonly status: DesignStatus,
    readonly note: string | null,
    readonly recipient: Person,
  ) {}
}
