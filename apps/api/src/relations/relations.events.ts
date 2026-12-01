import type { RequestStatus } from './domain/relations';

/** US-21.4: EA moved a relation request; the notification module emails whoever filed it. */
export class RelationRequestUpdated {
  static readonly event = 'relation-request.updated';
  constructor(
    readonly requestId: string,
    readonly proker: { id: string; name: string },
    readonly status: RequestStatus,
    readonly response: string | null,
    readonly requester: { userId: string; name: string; email: string },
  ) {}
}
