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

/** US-23.4: Biro Sosial Media posted the design; the notification module emails the requester the link. */
export class PublicationPosted {
  static readonly event = 'publication.posted';
  constructor(
    readonly designRequestId: string,
    readonly prokerName: string,
    readonly platform: string,
    readonly postLink: string,
    readonly requester: Person,
  ) {}
}
