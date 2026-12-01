/**
 * US-24.1–24.3 Biro Personalia GDPF assessment (Buku Biru 3.2): indicator locking, the assessment window, who
 * rates whom, and what a 360 rating must contain. Plain TypeScript: no Nest or Prisma.
 */
import type { RoleGroup } from '../../policy/domain/role-group';

export const PERSONALIA_CODE = 'PERSONALIA';

export const GDPF_ASPECTS = ['PENDIDIKAN', 'KESEJAHTERAAN', 'HARMONIS', 'SUPORTIF'] as const;
export type GdpfAspect = (typeof GDPF_ASPECTS)[number];
export const INDICATOR_KINDS = ['SUBJECTIVE_360', 'OBJECTIVE'] as const;
export type IndicatorKind = (typeof INDICATOR_KINDS)[number];
export const RATER_RELATIONS = ['SUPERIOR', 'PEER', 'REPORT'] as const;
export type RaterRelation = (typeof RATER_RELATIONS)[number];

export type AssessmentStatus = 'UPCOMING' | 'OPEN' | 'CLOSED';

/** `closesAt` is exclusive (the day after the last WIB day). */
export function assessmentStatus(a: { opensAt: Date; closesAt: Date }, now: Date): AssessmentStatus {
  if (now < a.opensAt) return 'UPCOMING';
  return now < a.closesAt ? 'OPEN' : 'CLOSED';
}

/** US-24.1 (409): indicators and sub-values change only while no assessment is open. */
export const indicatorsLocked = (assessments: { opensAt: Date; closesAt: Date }[], now: Date) =>
  assessments.some((a) => assessmentStatus(a, now) === 'OPEN');

/** US-24.2 (400): the first day is today or later and the last day is not before the first. */
export function windowProblem(opensOn: Date, lastDay: Date, today: Date): string | null {
  if (opensOn < today) return 'The assessment cannot open in the past';
  if (lastDay < opensOn) return 'The last day must not be before the first day';
  return null;
}

/** The part of a membership the rater plan needs. */
export interface RatedMember {
  id: string;
  roleGroup: RoleGroup;
  kesekjenanId: string | null;
  departmentId: string | null;
  biroId: string | null;
}

export interface PlannedRater {
  raterMembershipId: string;
  rateeMembershipId: string;
  relation: RaterRelation;
}

const BPH: readonly RoleGroup[] = ['SEKJEN_BIDANG', 'SEKJEN_ADM', 'SEKJEN_KEU'];

/** The direct superiors of `m` (Buku Biru line of command). */
function superiorsOf(m: RatedMember, all: RatedMember[]): RatedMember[] {
  const where = (group: RoleGroup, same: (o: RatedMember) => boolean) =>
    all.filter((o) => o.roleGroup === group && same(o));
  switch (m.roleGroup) {
    case 'STAFF': {
      if (m.biroId) return where('BIRO_LEAD', (o) => o.biroId === m.biroId);
      const leads = where('DEPT_LEAD', (o) => o.departmentId === m.departmentId);
      // A special biro (Biro Personalia) has no Kadep: its Asisten Biro answer to the Sekjen Bidang.
      return leads.length > 0
        ? leads
        : where('SEKJEN_BIDANG', (o) => o.kesekjenanId === m.kesekjenanId);
    }
    case 'BIRO_LEAD':
      return where('DEPT_LEAD', (o) => o.departmentId === m.departmentId);
    case 'DEPT_LEAD':
      return where('SEKJEN_BIDANG', (o) => o.kesekjenanId === m.kesekjenanId);
    case 'KETUA':
      return [];
    default:
      return where('KETUA', () => true);
  }
}

/** Members on the same level of the same unit (decided by the user: every peer rates every peer). */
function peerKey(m: RatedMember): string | null {
  switch (m.roleGroup) {
    case 'STAFF':
      return `staff:${m.biroId ?? m.departmentId}`;
    case 'BIRO_LEAD':
      return `biro:${m.biroId}`;
    case 'DEPT_LEAD':
      return `dept:${m.departmentId}`;
    case 'KETUA':
      return null;
    default:
      return BPH.includes(m.roleGroup) ? 'bph' : null;
  }
}

/**
 * US-24.2: the raters of every member: their direct superiors, their peers and their direct reports. Each
 * superior link gives two assignments (the superior rates the report, the report rates the superior).
 */
export function planRaters(members: RatedMember[]): PlannedRater[] {
  const plan: PlannedRater[] = [];
  for (const m of members) {
    for (const boss of superiorsOf(m, members)) {
      plan.push({ raterMembershipId: boss.id, rateeMembershipId: m.id, relation: 'SUPERIOR' });
      plan.push({ raterMembershipId: m.id, rateeMembershipId: boss.id, relation: 'REPORT' });
    }
    const key = peerKey(m);
    if (!key) continue;
    for (const o of members) {
      if (o.id !== m.id && peerKey(o) === key) {
        plan.push({ raterMembershipId: o.id, rateeMembershipId: m.id, relation: 'PEER' });
      }
    }
  }
  return plan;
}

/**
 * US-24.3: why this rating cannot be saved, or null. 403 not the assigned rater; 409 outside the window;
 * 400 when the scores do not cover exactly the active subjective indicators.
 */
export function ratingProblem(facts: {
  isRater: boolean;
  status: AssessmentStatus;
  indicatorIds: string[];
  subjectiveIds: string[];
}): { status: 400 | 403 | 409; message: string } | null {
  if (!facts.isRater) return { status: 403, message: 'Only the assigned rater fills this rating' };
  if (facts.status !== 'OPEN') {
    return { status: 409, message: 'Ratings are filled only while the assessment is open' };
  }
  const given = new Set(facts.indicatorIds);
  const exact =
    given.size === facts.indicatorIds.length &&
    given.size === facts.subjectiveIds.length &&
    facts.subjectiveIds.every((id) => given.has(id));
  return exact
    ? null
    : { status: 400, message: 'Rate every active 360 indicator exactly once' };
}
