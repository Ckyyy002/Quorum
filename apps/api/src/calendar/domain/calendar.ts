/**
 * US-8.5 cabinet calendar rules. Plain TypeScript: days are WIB days stored as 00:00 WIB (common/wib.ts).
 */

/** A month view shows six full weeks, so a request never needs more than 42 days. */
export const MAX_RANGE_DAYS = 42;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Why a `from`..`to` range (both inclusive WIB days) cannot be served, or null when it can. */
export function rangeProblem(from: Date, to: Date): string | null {
  if (to < from) return 'to must not be before from';
  const days = (to.getTime() - from.getTime()) / DAY_MS + 1;
  if (days > MAX_RANGE_DAYS) return `the range may cover at most ${MAX_RANGE_DAYS} days`;
  return null;
}

/** AC2: the event days shared by more than one proker, in ascending order. */
export function clashDays(eventDays: readonly Date[]): Date[] {
  const counts = new Map<number, number>();
  for (const day of eventDays) counts.set(day.getTime(), (counts.get(day.getTime()) ?? 0) + 1);
  return [...counts]
    .filter(([, n]) => n > 1)
    .map(([time]) => time)
    .sort((a, b) => a - b)
    .map((time) => new Date(time));
}
