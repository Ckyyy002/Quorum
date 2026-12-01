import type { RegistrationStatus } from './domain/program';

type Person = { userId: string; name: string; email: string };

/** US-15.2: confirmation email; `status` is ACCEPTED, or PENDING for a selective program. */
export class ProgramRegistered {
  static readonly event = 'program.registered';
  constructor(
    readonly programId: string,
    readonly programName: string,
    readonly status: RegistrationStatus,
    readonly participant: Person,
  ) {}
}

/** US-15.3 (decided by the user): the participant hears the selection result. */
export class ProgramRegistrationDecided {
  static readonly event = 'program.registration-decided';
  constructor(
    readonly programId: string,
    readonly programName: string,
    readonly status: 'ACCEPTED' | 'REJECTED',
    readonly participant: Person,
  ) {}
}
