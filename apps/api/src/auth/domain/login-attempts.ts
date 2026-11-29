/**
 * US-1.2 AC3: more than 5 failed logins per minute from one IP → 429. Only failures count, so a member who
 * logs in often is never slowed down. Plain TypeScript; times are epoch milliseconds.
 */
export const MAX_FAILED_LOGINS = 5;
export const FAILED_LOGIN_WINDOW_MS = 60_000;

/** The failures still inside the one-minute window; older ones are forgotten. */
export const recentFailures = (failures: readonly number[], now: number): number[] =>
  failures.filter((t) => now - t < FAILED_LOGIN_WINDOW_MS);

/** Five failures inside the window block the sixth attempt, whether its password is right or not. */
export const isLockedOut = (failures: readonly number[], now: number): boolean =>
  recentFailures(failures, now).length >= MAX_FAILED_LOGINS;
