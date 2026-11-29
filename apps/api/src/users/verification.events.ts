import type { VerificationStatus } from './domain/verification';

/** US-14.2: the Admin approved, rejected or revoked a request; the notification module emails the applicant. */
export class VerificationDecided {
  static readonly event = 'verification.decided';
  constructor(
    readonly userId: string,
    readonly name: string,
    readonly email: string,
    readonly status: VerificationStatus,
    readonly reason: string | null,
  ) {}
}
