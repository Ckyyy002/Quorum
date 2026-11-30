/**
 * US-18 student communities and their events, run by Departemen STI. Plain TypeScript: no Nest or Prisma.
 */
export const COMMUNITY_KINDS = ['OLAHRAGA', 'ESPORT', 'LAINNYA'] as const;
export type CommunityKind = (typeof COMMUNITY_KINDS)[number];

/** The department whose functionaries manage communities and post their events (Department.code). */
export const STI_DEPARTMENT_CODE = 'STI';

export type EventPhase = 'UPCOMING' | 'PAST';

/** US-18.3: an event moves to the archive once it has ended. Derived, never stored. */
export const eventPhase = (endsAt: Date, now: Date): EventPhase =>
  endsAt.getTime() <= now.getTime() ? 'PAST' : 'UPCOMING';

/** The same rule as a range on `endsAt`, for the list filter. */
export const phaseRange = (phase: EventPhase, now: Date): { gt: Date } | { lte: Date } =>
  phase === 'PAST' ? { lte: now } : { gt: now };

/**
 * US-18.2: an event must end after it starts, and posting (or moving) one that is already over announces
 * nothing. Null when the schedule is fine.
 */
export function scheduleProblem(startsAt: Date, endsAt: Date, now: Date): string | null {
  if (endsAt.getTime() <= startsAt.getTime()) return 'endsAt must be after startsAt';
  if (eventPhase(endsAt, now) === 'PAST') return 'The event has already ended';
  return null;
}
