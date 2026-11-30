import { dayHasPassed, wibDay, wibYmd } from '../../common/wib';

/**
 * US-17 competitions posted by Departemen RT. Plain TypeScript: no Nest or Prisma.
 */
export const COMPETITION_CATEGORIES = [
  'CP',
  'CTF',
  'UIUX',
  'DATA',
  'BUSINESS_PLAN',
  'KARYA_TULIS',
  'LAINNYA',
] as const;
export type CompetitionCategory = (typeof COMPETITION_CATEGORIES)[number];

export const COMPETITION_LEVELS = ['NASIONAL', 'INTERNASIONAL'] as const;
export type CompetitionLevel = (typeof COMPETITION_LEVELS)[number];

export const COMPETITION_STATUSES = ['OPEN', 'CLOSED'] as const;
export type CompetitionStatus = (typeof COMPETITION_STATUSES)[number];

/** The department whose functionaries post competitions (Department.code). */
export const RT_DEPARTMENT_CODE = 'RT';

/** US-17.1: derived, never stored. Registration is open until the deadline day (WIB) has ended. */
export const competitionStatus = (deadline: Date, now: Date): CompetitionStatus =>
  dayHasPassed(deadline, now) ? 'CLOSED' : 'OPEN';

/**
 * The same rule as a deadline range for SQL: OPEN means the deadline is today (WIB) or later, CLOSED means
 * before today. Kept next to `competitionStatus` so the list filter and the label can never disagree.
 */
export function statusRange(status: CompetitionStatus, now: Date): { gte?: Date; lt?: Date } {
  const today = wibDay(wibYmd(now));
  return status === 'OPEN' ? { gte: today } : { lt: today };
}

/** A new competition, or a moved deadline, must still be open: posting a closed one helps nobody. */
export const deadlineProblem = (deadline: Date, now: Date): string | null =>
  dayHasPassed(deadline, now) ? 'registrationDeadline has already passed' : null;
