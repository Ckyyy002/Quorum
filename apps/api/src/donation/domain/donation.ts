/**
 * US-22 Departemen SSD donation drives: who may donate when, verification, the disbursement cap and the
 * transparency totals. Plain TypeScript: no Nest or Prisma.
 */
import { dayHasPassed } from '../../common/wib';

/** The department whose functionaries verify donations (Department.code). */
export const SSD_DEPARTMENT_CODE = 'SSD';

export const DRIVE_STATUSES = ['OPEN', 'CLOSED'] as const;
export type DriveStatus = (typeof DRIVE_STATUSES)[number];

export const DONATION_STATUSES = ['PENDING', 'VERIFIED', 'REJECTED'] as const;
export type DonationStatus = (typeof DONATION_STATUSES)[number];

/** What the public report shows instead of the name of an anonymous donor. */
export const ANONYMOUS_NAME = 'Anonim';

/** US-22.1 (400): the period ends on or after the day it starts. */
export const periodProblem = (startsOn: Date, endsOn: Date): string | null =>
  endsOn < startsOn ? 'endsOn must not be before startsOn' : null;

/**
 * US-22.2 (409): donations are reported for an open drive, from its first day until its last day has ended (WIB).
 * `startsOn`/`endsOn` are 00:00 WIB of those days.
 */
export function donateProblem(
  d: { status: DriveStatus; startsOn: Date; endsOn: Date },
  now: Date,
): string | null {
  if (d.status !== 'OPEN') return 'The drive is closed';
  if (now < d.startsOn) return 'The drive has not started yet';
  if (dayHasPassed(d.endsOn, now)) return 'The drive has ended';
  return null;
}

/** US-22.2 (400): a transfer cannot be dated in the future. */
export const transferProblem = (transferredOn: Date, now: Date): string | null =>
  transferredOn > now ? 'transferredOn cannot be in the future' : null;

/** US-22.3: each donation is decided once; a rejection needs a reason the donor can act on. */
export function decideProblem(
  current: DonationStatus,
  next: 'VERIFIED' | 'REJECTED',
  reason?: string,
): { status: 400 | 409; message: string } | null {
  if (current !== 'PENDING') return { status: 409, message: 'This donation is decided already' };
  if (next === 'REJECTED' && (reason?.trim().length ?? 0) < 10) {
    return { status: 400, message: 'A rejection needs a reason of at least 10 characters' };
  }
  return null;
}

/** US-22.4 (409): the money paid out may never exceed the verified donations. */
export function disburseProblem(verified: number, disbursed: number, amount: number) {
  return disbursed + amount > verified
    ? `Only Rp ${verified - disbursed} of verified donations is left to disburse`
    : null;
}

export interface Totals {
  target: number;
  verified: number;
  disbursed: number;
}

/** US-22.5: collected vs target (rounded down, capped at 100 for the bar) and what is still held. */
export function transparency({ target, verified, disbursed }: Totals) {
  return {
    target,
    collected: verified,
    percent: target > 0 ? Math.min(100, Math.floor((verified * 100) / target)) : 0,
    disbursed,
    balance: verified - disbursed,
  };
}

/** US-22.5: the name the report shows. Anonymous donors are never named, not even to SSD. */
export const publicName = (d: { anonymous: boolean; displayName: string | null }) =>
  d.anonymous || !d.displayName ? ANONYMOUS_NAME : d.displayName;
