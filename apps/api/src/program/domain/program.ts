/**
 * US-15 Departemen SRD development programs: registration window, target batches, selection and the pass rule.
 * Plain TypeScript: no Nest or Prisma. The QR token rules are the meeting ones (meeting/domain/attendance-rules).
 */

/** The department whose functionaries run programs (Department.code). */
export const SRD_DEPARTMENT_CODE = 'SRD';

export const PROGRAM_STATUSES = ['DRAFT', 'PUBLISHED', 'CLOSED'] as const;
export type ProgramStatus = (typeof PROGRAM_STATUSES)[number];

export const REGISTRATION_STATUSES = ['PENDING', 'ACCEPTED', 'REJECTED'] as const;
export type RegistrationStatus = (typeof REGISTRATION_STATUSES)[number];

/** US-15.1 (400): the registration window must close after it opens. */
export const windowProblem = (opensAt: Date, closesAt: Date): string | null =>
  closesAt <= opensAt ? 'registrationClosesAt must be after registrationOpensAt' : null;

/** US-15.1 (400): a session ends after it starts and is not over already. */
export function sessionProblem(startsAt: Date, endsAt: Date, now: Date): string | null {
  if (endsAt <= startsAt) return 'endsAt must be after startsAt';
  if (endsAt <= now) return 'The session has already ended';
  return null;
}

/** US-15.1 (409): a quota below the people already holding a seat would drop someone silently. */
export const quotaProblem = (quota: number | null, taken: number): string | null =>
  quota !== null && quota < taken
    ? `${taken} people are registered already; the quota cannot be lower`
    : null;

/**
 * US-15.2 (403, decided by the user): an empty list means every batch; otherwise the batch of the approved
 * Mahasiswa TC verification must be listed, so a functionary without one is refused.
 */
export function batchProblem(targetBatches: readonly number[], batchYear: number | null) {
  if (targetBatches.length === 0) return null;
  return batchYear !== null && targetBatches.includes(batchYear)
    ? null
    : `This program is for batches ${targetBatches.join(', ')}`;
}

/** US-15.2 (409): why this person cannot register now, or null. `taken` counts PENDING and ACCEPTED. */
export function registerProblem(
  p: {
    status: ProgramStatus;
    registrationOpensAt: Date;
    registrationClosesAt: Date;
    quota: number | null;
  },
  taken: number,
  now: Date,
): string | null {
  if (p.status !== 'PUBLISHED') return 'Registration is not open';
  if (now < p.registrationOpensAt) return 'Registration has not opened yet';
  if (now > p.registrationClosesAt) return 'Registration has closed';
  if (p.quota !== null && taken >= p.quota) return 'The program is full';
  return null;
}

/** US-15.2 (409): cancelling is allowed while the registration window is open. */
export const cancelProblem = (closesAt: Date, now: Date): string | null =>
  now > closesAt ? 'Registration has closed; it can no longer be cancelled' : null;

/** US-15.1 (409): a program somebody registered for can only be closed, never deleted. */
export const deleteProblem = (registered: number): string | null =>
  registered > 0 ? 'A program with registrants can only be closed' : null;

/** US-15.3 (409): only a selective program has decisions, and each registration is decided once. */
export function decideProblem(selective: boolean, status: RegistrationStatus): string | null {
  if (!selective) return 'Registrations of this program are accepted automatically';
  if (status !== 'PENDING') return 'This registration is decided already';
  return null;
}

/** US-15.3 (409): attendance runs for a published program, from 30 minutes before the session (as meetings). */
export function openAttendanceProblem(
  status: ProgramStatus,
  startsAt: Date,
  now: Date,
  earlyMs: number,
): string | null {
  if (status !== 'PUBLISHED') return 'Attendance runs only for a published program';
  if (now.getTime() < startsAt.getTime() - earlyMs) {
    return 'Attendance opens 30 minutes before the session';
  }
  return null;
}

/**
 * US-15.3: check-ins and QR tokens need the session's attendance open *and* the program still published, because
 * closing a program does not touch its sessions' `attendanceOpen` flag.
 */
export const attendanceRunning = (status: ProgramStatus, attendanceOpen: boolean): boolean =>
  status === 'PUBLISHED' && attendanceOpen;

export type PassStatus = 'ONGOING' | 'PASSED' | 'NOT_PASSED';

export interface PassResult {
  attended: number;
  total: number;
  /** Rounded down, for display; the decision itself uses whole numbers only. */
  percent: number;
  status: PassStatus;
}

/**
 * US-15.3, 15.4: attended sessions out of all sessions of the program. PASSED as soon as the threshold is
 * reached (it cannot be lost); NOT_PASSED once every session has ended below it; ONGOING before that.
 * Derived on every read, never stored, so it is "automatic" without a scheduled job.
 */
export function passStatus(
  attended: number,
  sessionEnds: readonly Date[],
  threshold: number,
  now: Date,
): PassResult {
  const total = sessionEnds.length;
  const percent = total === 0 ? 0 : Math.floor((attended * 100) / total);
  // attended / total >= threshold / 100, kept in integers so 2/3 vs 66 % has no rounding surprise.
  const passed = total > 0 && attended * 100 >= threshold * total;
  const allEnded = total > 0 && sessionEnds.every((end) => end <= now);
  const status: PassStatus = passed ? 'PASSED' : allEnded ? 'NOT_PASSED' : 'ONGOING';
  return { attended, total, percent, status };
}
