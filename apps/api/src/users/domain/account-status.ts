/**
 * US-2.10: when the Admin may deactivate or reactivate an account. Plain TypeScript; the service answers
 * `SELF` with 400 and `ALREADY` with 409.
 */
export type AccountProblem = 'SELF' | 'ALREADY';

export function deactivateProblem(
  adminId: string,
  target: { id: string; deactivatedAt: Date | null },
): AccountProblem | null {
  // AC2: the Admin cannot lock themselves out (and maybe leave the system without an Admin).
  if (target.id === adminId) return 'SELF';
  if (target.deactivatedAt) return 'ALREADY';
  return null;
}

export const reactivateProblem = (target: { deactivatedAt: Date | null }): AccountProblem | null =>
  target.deactivatedAt ? null : 'ALREADY';
