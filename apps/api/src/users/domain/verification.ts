/**
 * US-14 Mahasiswa TC verification rules. Plain TypeScript: no Nest or Prisma.
 */
export type VerificationStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'REVOKED';
export type VerificationDecision = 'approve' | 'reject' | 'revoke';

/** The Admin's possible moves; anything else is a 409 (decided already, or never approved). */
const TRANSITIONS: Record<
  VerificationDecision,
  { from: VerificationStatus; to: VerificationStatus }
> = {
  approve: { from: 'PENDING', to: 'APPROVED' },
  reject: { from: 'PENDING', to: 'REJECTED' },
  revoke: { from: 'APPROVED', to: 'REVOKED' },
};

/** The status after `decision`, or null when the request is not in the state that decision needs. */
export function decide(
  status: VerificationStatus,
  decision: VerificationDecision,
): VerificationStatus | null {
  const move = TRANSITIONS[decision];
  return move.from === status ? move.to : null;
}

/**
 * US-14.1: why this user cannot request verification now, or null. A functionary already counts as Mahasiswa
 * TC; a rejected or revoked user may apply again with a new request.
 */
export function requestProblem(
  hasActiveMembership: boolean,
  latest: { status: VerificationStatus } | null,
): string | null {
  if (hasActiveMembership) return 'Functionaries already count as Mahasiswa TC';
  if (latest?.status === 'PENDING') return 'Your request is still waiting for the Admin';
  if (latest?.status === 'APPROVED') return 'You are already verified';
  return null;
}

/** Department-stories rule: every active functionary counts as Mahasiswa TC, plus Admin-approved students. */
export const isMahasiswaTc = (hasActiveMembership: boolean, approved: boolean): boolean =>
  hasActiveMembership || approved;

/** A plausible angkatan: from 2000 up to this year (a new student is verified in their first year). */
export const batchYearProblem = (year: number, now: Date): string | null =>
  year >= 2000 && year <= now.getUTCFullYear()
    ? null
    : 'batchYear must be between 2000 and this year';
