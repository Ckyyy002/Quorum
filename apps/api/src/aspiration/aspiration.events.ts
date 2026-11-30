import type { AspirationStatus } from './domain/aspiration';

/** US-16.2: SW responded to a named aspiration; the notification module emails its author. */
export class AspirationResponded {
  static readonly event = 'aspiration.responded';
  constructor(
    readonly aspirationId: string,
    readonly title: string,
    readonly status: AspirationStatus,
    readonly response: string,
    readonly author: { userId: string; name: string; email: string },
  ) {}
}
