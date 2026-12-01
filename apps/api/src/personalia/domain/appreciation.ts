/**
 * US-24.8 appreciation (Buku Biru 3.2): the best functionaries by semester report score. Plain TypeScript.
 */
import type { RoleGroup } from '../../policy/domain/role-group';

export const APPRECIATION_CATEGORIES = [
  'STAFF',
  'BIRO_LEAD',
  'KEPALA_DEPARTEMEN',
  'SEKRETARIS_DEPARTEMEN',
] as const;
export type AppreciationCategory = (typeof APPRECIATION_CATEGORIES)[number];

/** Top places per category (decided by the user: Kawakabiro = Kabiro + Wakabiro). */
export const TOP = 3;

export interface Candidate {
  membershipId: string;
  name: string;
  position: string;
  roleGroup: RoleGroup;
  departmentId: string | null;
  /** Null when the report scored nothing: such a person is not ranked. */
  overall: number | null;
}

export interface Winner {
  category: AppreciationCategory;
  membershipId: string;
  rank: number;
  overall: number;
}

/** Higher score first; equal scores by name, so the order is stable and explainable. */
type Scored = Candidate & { overall: number };

const byScore = (a: Scored, b: Scored) => b.overall - a.overall || a.name.localeCompare(b.name);

const top = (category: AppreciationCategory, people: Scored[], n: number): Winner[] =>
  people
    .sort(byScore)
    .slice(0, n)
    .map((c, i) => ({
      category,
      membershipId: c.membershipId,
      rank: i + 1,
      overall: c.overall,
    }));

/**
 * US-24.8: the best Staf of every department and special biro (Asisten Biro count as Staf), and the top 3
 * Kawakabiro, Kepala Departemen and Sekretaris Departemen. Only people with a scored report are ranked.
 */
export function rankAppreciation(candidates: readonly Candidate[]): Winner[] {
  const scored = candidates.filter((c): c is Scored => c.overall !== null);
  const staffByDepartment = new Map<string, Scored[]>();
  for (const c of scored) {
    if (c.roleGroup !== 'STAFF' || !c.departmentId) continue;
    staffByDepartment.set(c.departmentId, [...(staffByDepartment.get(c.departmentId) ?? []), c]);
  }
  return [
    ...[...staffByDepartment.values()].flatMap((people) => top('STAFF', people, 1)),
    ...top(
      'BIRO_LEAD',
      scored.filter((c) => c.roleGroup === 'BIRO_LEAD'),
      TOP,
    ),
    ...top(
      'KEPALA_DEPARTEMEN',
      scored.filter((c) => c.position === 'KEPALA_DEPARTEMEN'),
      TOP,
    ),
    ...top(
      'SEKRETARIS_DEPARTEMEN',
      scored.filter((c) => c.position === 'SEKRETARIS_DEPARTEMEN'),
      TOP,
    ),
  ];
}
