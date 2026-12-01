import { SW_DEPARTMENT_CODE } from '../../aspiration/domain/aspiration';
import { STI_DEPARTMENT_CODE } from '../../community/domain/community';
import { RT_DEPARTMENT_CODE } from '../../competition/domain/competition';
import { IA_DEPARTMENT_CODE } from '../../internal-event/domain/internal-event';
import {
  CMI_DEPARTMENT_CODE,
  CREATIVE_DESIGN_BIRO,
  SOCIAL_MEDIA_BIRO,
} from '../../design/domain/design';
import { SSD_DEPARTMENT_CODE } from '../../donation/domain/donation';
import { EDD_DEPARTMENT_CODE } from '../../merch/domain/merch';
import { SRD_DEPARTMENT_CODE } from '../../program/domain/program';
import { EA_DEPARTMENT_CODE } from '../../relations/domain/relations';
import { PERSONALIA_CODE } from '../../personalia/domain/gdpf';
import { isMahasiswaTc } from '../../users/domain/verification';
import type { Position, RoleGroup } from './role-group';

/** Who is asking: global admin flag plus the active membership in the active period, if any. */
export interface Actor {
  userId: string;
  isAdmin: boolean;
  membership: ActorMembership | null;
  /** US-14.2: the Admin approved this user as Mahasiswa TC (functionaries count without it). */
  verifiedStudent?: boolean;
}

export interface ActorMembership {
  id: string;
  position: Position;
  roleGroup: RoleGroup;
  /** The kesekjenan this member belongs to or oversees (Sekjen Bidang); null for Ketua and Sekjen Adm/Keu. */
  kesekjenanId: string | null;
  departmentId: string | null;
  /** The department's code (e.g. SW), for the department services of EP-15 … EP-24. */
  departmentCode?: string | null;
  biroId: string | null;
  /** The biro's code (e.g. CREATIVE_DESIGN), for biro-level services such as US-23. */
  biroCode?: string | null;
  coversKesekjenanId: string | null;
  /** Sekjen Bidang only: codes of the special biros of their kesekjenan, which they lead (e.g. PERSONALIA). */
  ledSpecialBiroCodes?: string[];
}

/** The resource an action targets, reduced to the ids the rules compare. */
export interface Scope {
  kesekjenanId?: string;
  departmentId?: string;
  /** The department is a special biro such as Biro Personalia, led by its kesekjenan's Sekjen Bidang. */
  specialBiro?: boolean;
  /** For a proker: its executing biro and PIC. */
  biroId?: string | null;
  picMembershipId?: string | null;
  /** For a task: who it is assigned to ("own" in the permission matrix). */
  assigneeMembershipId?: string | null;
  /** G5: only the active period can be changed. */
  periodActive?: boolean;
  /** For a document: its author (G9) and status (visibility). */
  authorId?: string;
  documentStatus?: string;
  /** Whether some active Sekjen Adm / Sekjen Keu covers the kesekjenan; if not, any holder reviews it. */
  adminCovered?: boolean;
  financeCovered?: boolean;
  /** For a meeting: the type being scheduled, its organizer and who is invited. */
  meetingType?: string;
  organizerMembershipId?: string;
  inviteeMembershipIds?: readonly string[];
}

/** BPH: the Ketua and every Sekjen (US-6.7: any of them organizes BPH and Kabinet meetings). */
const BPH_GROUPS: readonly string[] = ['KETUA', 'SEKJEN_BIDANG', 'SEKJEN_ADM', 'SEKJEN_KEU'];

/**
 * D in the permission matrix. A special biro has no Kadep, so the Sekjen Bidang of its kesekjenan acts as
 * Dept lead (Sekjen Personalia for Biro Personalia, US-6.5 AC2).
 */
function leadsDepartment(m: ActorMembership | null, scope: Scope): boolean {
  if (m?.roleGroup === 'DEPT_LEAD') return m.departmentId === scope.departmentId;
  return (
    m?.roleGroup === 'SEKJEN_BIDANG' && !!scope.specialBiro && m.kesekjenanId === scope.kesekjenanId
  );
}

/** B: the proker is executed by my biro. */
function leadsBiro(m: ActorMembership | null, scope: Scope): boolean {
  return m?.roleGroup === 'BIRO_LEAD' && !!m.biroId && m.biroId === scope.biroId;
}

/** P: I am the proker's PIC. */
function isPic(m: ActorMembership | null, scope: Scope): boolean {
  return !!m && m.id === scope.picMembershipId;
}

/** The organizer of the meeting a task came from. */
function organizes(m: ActorMembership | null, scope: Scope): boolean {
  return !!m && !!scope.organizerMembershipId && m.id === scope.organizerMembershipId;
}

/** D, B or P: the people who run a proker day to day. */
function runsProker(m: ActorMembership | null, scope: Scope): boolean {
  return leadsDepartment(m, scope) || leadsBiro(m, scope) || isPic(m, scope);
}

/** C: I am a Sekjen Adm (or Keu) covering the kesekjenan, or nobody covers it (product.md → Review coverage). */
function coversAdmin(m: ActorMembership | null, scope: Scope): boolean {
  return (
    m?.roleGroup === 'SEKJEN_ADM' &&
    (m.coversKesekjenanId === scope.kesekjenanId || !scope.adminCovered)
  );
}

function coversFinance(m: ActorMembership | null, scope: Scope): boolean {
  return (
    m?.roleGroup === 'SEKJEN_KEU' &&
    (m.coversKesekjenanId === scope.kesekjenanId || !scope.financeCovered)
  );
}

/** Department services (EP-15 … 24) are open to every Mahasiswa TC and the Admin. */
const usesServices = (actor: Actor) =>
  actor.isAdmin || isMahasiswaTc(actor.membership !== null, !!actor.verifiedStudent);

/** "Fungsionaris <DEPT>": any active member of the department with that code. */
const worksIn = (actor: Actor, code: string) => actor.membership?.departmentCode === code;

/**
 * US-23 (decided by the user): biro-level CMI work goes to that biro's members, and to the Kadep/Sekdep CMI who
 * lead every biro of the department.
 */
const worksInCmiBiro = (actor: Actor, biroCode: string) =>
  actor.membership?.departmentCode === CMI_DEPARTMENT_CODE &&
  (actor.membership.biroCode === biroCode || actor.membership.roleGroup === 'DEPT_LEAD');

/** US-24: Biro Personalia's Asisten Biro, and the Sekjen Bidang who leads that special biro. */
const worksInPersonalia = (actor: Actor) =>
  worksIn(actor, PERSONALIA_CODE) ||
  (actor.membership?.roleGroup === 'SEKJEN_BIDANG' &&
    (actor.membership.ledSpecialBiroCodes ?? []).includes(PERSONALIA_CODE));

/** G9: nobody reviews or approves a document they authored. */
const isAuthor = (actor: Actor, scope: Scope) => actor.userId === scope.authorId;

/**
 * Every authorization rule in one table (product.md → Permission matrix). Each story adds its actions
 * here; controllers only name the action via @CheckPolicy().
 */
const RULES = {
  /** Periods, units and memberships. */
  'org:manage': (actor: Actor) => actor.isAdmin,

  /** US-2.7: biros, leaders and members of one department. */
  'department:overview': (actor: Actor, scope: Scope) => {
    const m = actor.membership;
    if (actor.isAdmin || m?.roleGroup === 'KETUA') return true;
    if (m?.roleGroup === 'SEKJEN_BIDANG') return m.kesekjenanId === scope.kesekjenanId;
    if (m?.roleGroup === 'DEPT_LEAD') return m.departmentId === scope.departmentId;
    return false;
  },

  /** US-2.8: read-only view of every department in one kesekjenan. */
  'kesekjenan:overview': (actor: Actor, scope: Scope) => {
    const m = actor.membership;
    if (actor.isAdmin || m?.roleGroup === 'KETUA') return true;
    return m?.roleGroup === 'SEKJEN_BIDANG' && m.kesekjenanId === scope.kesekjenanId;
  },

  /** Proker detail: every member and the admin; a guest only gets the public list (US-3.8). */
  'proker:view': (actor: Actor) => actor.isAdmin || actor.membership !== null,

  /** US-3.1, 3.2: create, delete, and set the executing biro and PIC — Dept lead of the department. */
  'proker:manage': (actor: Actor, scope: Scope) =>
    !!scope.periodActive && leadsDepartment(actor.membership, scope),

  /** US-3.2, 3.3, 3.7: edit details, event date and type. */
  'proker:edit': (actor: Actor, scope: Scope) => {
    const m = actor.membership;
    if (!scope.periodActive) return false;
    return (
      m?.roleGroup === 'KETUA' ||
      leadsDepartment(m, scope) ||
      leadsBiro(m, scope) ||
      isPic(m, scope)
    );
  },

  /** US-3.6: the people running the proker move its status (the Ketua oversees, not runs). */
  'proker:status': (actor: Actor, scope: Scope) => {
    const m = actor.membership;
    if (!scope.periodActive) return false;
    return leadsDepartment(m, scope) || leadsBiro(m, scope) || isPic(m, scope);
  },

  /** US-3.4 AC2, AC4: the same people tick checklist items. */
  'checklist:tick': (actor: Actor, scope: Scope) =>
    !!scope.periodActive &&
    (leadsDepartment(actor.membership, scope) ||
      leadsBiro(actor.membership, scope) ||
      isPic(actor.membership, scope)),

  /** US-3.10 AC1: the same people fill the post-event evaluation. */
  'proker:evaluate': (actor: Actor, scope: Scope) =>
    !!scope.periodActive &&
    (leadsDepartment(actor.membership, scope) ||
      leadsBiro(actor.membership, scope) ||
      isPic(actor.membership, scope)),

  /** US-3.9 AC1: the PIC or a Dept lead sets the committee. */
  'committee:set': (actor: Actor, scope: Scope) =>
    !!scope.periodActive &&
    (leadsDepartment(actor.membership, scope) || isPic(actor.membership, scope)),

  /**
   * US-4.1, 4.2: create, edit, reassign and delete the proker's tasks — D, B, P; a meeting next action is
   * also managed by the meeting's organizer (US-6.3).
   */
  'task:manage': (actor: Actor, scope: Scope) =>
    !!scope.periodActive &&
    (runsProker(actor.membership, scope) || organizes(actor.membership, scope)),

  /** US-4.3 AC1: the same people, plus the assignee for their own task. */
  'task:status': (actor: Actor, scope: Scope) => {
    const m = actor.membership;
    if (!scope.periodActive) return false;
    return (
      runsProker(m, scope) || organizes(m, scope) || (!!m && m.id === scope.assigneeMembershipId)
    );
  },

  /**
   * US-6.1, 6.4–6.7: who organizes which meeting type (product.md → Permission matrix). The unit scope comes
   * from the id the request names (kesekjenan, department, biro or proker).
   */
  'meeting:schedule': (actor: Actor, scope: Scope) => {
    const m = actor.membership;
    switch (scope.meetingType) {
      case 'BPH':
      case 'KABINET':
        return !!m && BPH_GROUPS.includes(m.roleGroup);
      case 'KESEKJENAN':
        return (
          !!scope.periodActive &&
          m?.roleGroup === 'SEKJEN_BIDANG' &&
          m.kesekjenanId === scope.kesekjenanId
        );
      case 'DEPARTEMEN':
        return !!scope.periodActive && leadsDepartment(m, scope);
      case 'BIRO':
        return !!scope.periodActive && leadsBiro(m, scope);
      case 'PROKER':
        return !!scope.periodActive && (leadsDepartment(m, scope) || isPic(m, scope));
      default:
        return false;
    }
  },

  /** US-6.8, 8.5 AC3: invitees and the organizer; the Ketua and Sekjen Adm (meeting records) see all. */
  'meeting:view': (actor: Actor, scope: Scope) => {
    const m = actor.membership;
    if (seesAllMeetings(actor)) return true;
    return (
      !!m && (m.id === scope.organizerMembershipId || !!scope.inviteeMembershipIds?.includes(m.id))
    );
  },

  /** US-6.2, 6.3: reschedule, cancel and write the minutes — the organizer only. */
  'meeting:organize': (actor: Actor, scope: Scope) =>
    !!scope.periodActive && actor.membership?.id === scope.organizerMembershipId,

  /** US-7.1 AC2: only invitees check in (the organizer is always invited); the Ketua seeing a meeting is not enough. */
  'attendance:check-in': (actor: Actor, scope: Scope) =>
    !!scope.periodActive &&
    !!actor.membership &&
    !!scope.inviteeMembershipIds?.includes(actor.membership.id),

  /**
   * US-9.1 (permission matrix: Admin, Ketua, Sekjen Bidang for their kesekjenan, Sekjen Adm/Keu for the covered
   * ones). Which kesekjenan appear is narrowed by `documentVisibility`.
   */
  'dashboard:organization': (actor: Actor) =>
    actor.isAdmin ||
    ['KETUA', 'SEKJEN_BIDANG', 'SEKJEN_ADM', 'SEKJEN_KEU'].includes(
      actor.membership?.roleGroup ?? '',
    ),

  /** US-9.3: the budget overview belongs to the Sekjen Keuangan's duties, plus the Ketua and Admin. */
  'dashboard:budget': (actor: Actor) =>
    actor.isAdmin || ['KETUA', 'SEKJEN_KEU'].includes(actor.membership?.roleGroup ?? ''),

  /** US-8.4: the document tracker is for the people who chase deadlines; rows are limited by `documentVisibility`. */
  /** US-14.2: verifying Mahasiswa TC is the Admin's job (department-stories.md → New role). */
  'verification:manage': (actor: Actor) => actor.isAdmin,

  /** US-16.1, 16.3, 16.4: Mahasiswa TC (and the Admin) send, browse and track aspirations. */
  'aspiration:use': usesServices,

  /** US-16.2 (decided by the user): every functionary of Departemen SW responds to and hides aspirations. */
  'aspiration:manage': (actor: Actor) => worksIn(actor, SW_DEPARTMENT_CODE),

  /** US-17.3: Mahasiswa TC (and the Admin) browse competitions. */
  'competition:view': usesServices,

  /** US-17.1, 17.2: every functionary of Departemen RT posts, edits and archives them. */
  'competition:manage': (actor: Actor) => worksIn(actor, RT_DEPARTMENT_CODE),

  /** US-18.3: Mahasiswa TC (and the Admin) browse communities and their events. */
  'community:view': usesServices,

  /** US-18.1, 18.2: only Departemen STI manages communities and posts their events. */
  'community:manage': (actor: Actor) => worksIn(actor, STI_DEPARTMENT_CODE),

  /** US-20.2: Mahasiswa TC browse internal events; which ones they see depends on the audience. */
  'internal-event:view': usesServices,

  /** US-20.1, 20.3: IA functionaries draft and edit events and run their attendance. */
  'internal-event:manage': (actor: Actor) => worksIn(actor, IA_DEPARTMENT_CODE),

  /** US-20.1: only the Kadep/Sekdep IA publishes an event. */
  'internal-event:publish': (actor: Actor) =>
    worksIn(actor, IA_DEPARTMENT_CODE) && actor.membership?.roleGroup === 'DEPT_LEAD',

  /** US-19.3: Mahasiswa TC (and the Admin) browse the merch catalogue. */
  'merch:view': usesServices,

  /** US-19.1, 19.2: EDD functionaries keep products, stock and sales. */
  'merch:manage': (actor: Actor) => worksIn(actor, EDD_DEPARTMENT_CODE),

  /** US-19.1 (cost price), 19.4: EDD and the Sekjen Keuangan read costs, the sales report and deposits. */
  'merch:report': (actor: Actor) =>
    worksIn(actor, EDD_DEPARTMENT_CODE) || actor.membership?.roleGroup === 'SEKJEN_KEU',

  /** US-19.4: only the Kadep/Sekdep of EDD records profit deposits to the HMTC treasury. */
  'merch:deposit': (actor: Actor) =>
    worksIn(actor, EDD_DEPARTMENT_CODE) && actor.membership?.roleGroup === 'DEPT_LEAD',

  /** US-23.1: the proker's PIC, its biro leads (Kabiro/Kawakabiro) or the Kadep/Sekdep ask CMI for a design. */
  'design:request': (actor: Actor, scope: Scope) =>
    !!scope.periodActive && runsProker(actor.membership, scope),

  /** US-23.2: Biro Creative Design (and the Kadep/Sekdep CMI) accepts, assigns, designs and uploads. */
  'design:process': (actor: Actor) => worksInCmiBiro(actor, CREATIVE_DESIGN_BIRO),

  /** US-23.1: a proker's design requests are read by its department, Biro Creative Design and BPH. */
  'design:view': (actor: Actor, scope: Scope) =>
    worksInCmiBiro(actor, CREATIVE_DESIGN_BIRO) ||
    BPH_GROUPS.includes(actor.membership?.roleGroup ?? '') ||
    (!!actor.membership && actor.membership.departmentId === scope.departmentId),

  /** US-23.4: Biro Sosial Media (and the Kadep/Sekdep CMI) posts, reschedules and records engagement. */
  'publication:process': (actor: Actor) => worksInCmiBiro(actor, SOCIAL_MEDIA_BIRO),

  /** US-23.4 (decided by the user): the social media calendar is read by CMI and BPH. */
  'publication:view': (actor: Actor) =>
    worksIn(actor, CMI_DEPARTMENT_CODE) || BPH_GROUPS.includes(actor.membership?.roleGroup ?? ''),

  /** US-23.5 (decided by the user): CMI and the proker's own department upload documentation. */
  'documentation:manage': (actor: Actor, scope: Scope) =>
    !!scope.periodActive &&
    (worksIn(actor, CMI_DEPARTMENT_CODE) ||
      (!!actor.membership && actor.membership.departmentId === scope.departmentId)),

  /** US-23.5: documentation is read by the proker's department, CMI and BPH. */
  'documentation:view': (actor: Actor, scope: Scope) =>
    worksIn(actor, CMI_DEPARTMENT_CODE) ||
    BPH_GROUPS.includes(actor.membership?.roleGroup ?? '') ||
    (!!actor.membership && actor.membership.departmentId === scope.departmentId),

  /** US-24.1–24.2: Biro Personalia (its Asisten Biro and its Sekjen Bidang) runs the GDPF assessment. */
  'gdpf:manage': (actor: Actor) => worksInPersonalia(actor),

  /** US-24.6: Personalia reads every semester report, a Kadep/Sekdep those of their department (service filters). */
  'gdpf:reports': (actor: Actor) =>
    worksInPersonalia(actor) || actor.membership?.roleGroup === 'DEPT_LEAD',

  /** US-24.3: every functionary of the active period reads the indicators and fills the ratings assigned to them. */
  'gdpf:rate': (actor: Actor) => !!actor.membership,

  /** US-22.2, 22.5: Mahasiswa TC (and functionaries) donate and read the transparency report. */
  'donation:view': usesServices,

  /** US-22.3: SSD functionaries verify or reject reported donations. */
  'donation:verify': (actor: Actor) => worksIn(actor, SSD_DEPARTMENT_CODE),

  /** US-22.1, 22.4: only the Kadep/Sekdep SSD opens and closes drives and records disbursements. */
  'donation:manage': (actor: Actor) =>
    worksIn(actor, SSD_DEPARTMENT_CODE) && actor.membership?.roleGroup === 'DEPT_LEAD',

  /** US-15.2, 15.4: Mahasiswa TC (and the Admin) browse programs and register. */
  'program:view': usesServices,

  /** US-15.1, 15.3: SRD functionaries draft programs, run sessions, selection and attendance. */
  'program:manage': (actor: Actor) => worksIn(actor, SRD_DEPARTMENT_CODE),

  /** US-15.1: only the Kadep/Sekdep SRD publishes and closes a program. */
  'program:publish': (actor: Actor) =>
    worksIn(actor, SRD_DEPARTMENT_CODE) && actor.membership?.roleGroup === 'DEPT_LEAD',

  /** US-21.1–21.3 (decided by the user): partner and alumni books hold contact data, so only EA and BPH read them. */
  'relations:view': (actor: Actor) =>
    worksIn(actor, EA_DEPARTMENT_CODE) || BPH_GROUPS.includes(actor.membership?.roleGroup ?? ''),

  /** US-21.1–21.4: EA functionaries keep the books and answer relation requests. */
  'relations:manage': (actor: Actor) => worksIn(actor, EA_DEPARTMENT_CODE),

  /** US-21.4: the Kadep/Sekdep of the proker's department asks EA for a relation. */
  'relations:request': (actor: Actor, scope: Scope) =>
    !!scope.periodActive && leadsDepartment(actor.membership, scope),

  /** US-21.4: a proker's requests are read by its department, EA and BPH. */
  'relations:request-view': (actor: Actor, scope: Scope) =>
    worksIn(actor, EA_DEPARTMENT_CODE) ||
    BPH_GROUPS.includes(actor.membership?.roleGroup ?? '') ||
    (!!actor.membership && actor.membership.departmentId === scope.departmentId),

  /** US-8.5 AC3: every member sees proker events; meetings are filtered by seesAllMeetings / invitation. */
  'calendar:view': (actor: Actor) => actor.isAdmin || actor.membership !== null,

  /** US-12.1 (decided by the user): BPH and the Admin read the audit log. */
  'audit:view': (actor: Actor) =>
    actor.isAdmin || BPH_GROUPS.includes(actor.membership?.roleGroup ?? ''),

  'tracker:view': (actor: Actor) =>
    actor.isAdmin ||
    ['KETUA', 'SEKJEN_BIDANG', 'SEKJEN_ADM', 'SEKJEN_KEU', 'DEPT_LEAD'].includes(
      actor.membership?.roleGroup ?? '',
    ),

  /** US-3.5: the biro's own leads, and everyone above them. */
  'biro:overview': (actor: Actor, scope: Scope) => {
    const m = actor.membership;
    if (actor.isAdmin || m?.roleGroup === 'KETUA') return true;
    if (m?.roleGroup === 'SEKJEN_BIDANG') return m.kesekjenanId === scope.kesekjenanId;
    return leadsDepartment(m, scope) || leadsBiro(m, scope);
  },

  /**
   * product.md → Document visibility: SIGNED/ARCHIVED to every member; earlier stages to the department
   * (its leads, biros and the PIC), the covering Sekjen Adm/Keu, the kesekjenan's Sekjen Bidang and Ketua.
   */
  'document:view': (actor: Actor, scope: Scope) => {
    const m = actor.membership;
    if (actor.isAdmin || m?.roleGroup === 'KETUA') return true;
    if (!m) return false;
    if (scope.documentStatus === 'SIGNED' || scope.documentStatus === 'ARCHIVED') return true;
    if (m.roleGroup === 'SEKJEN_BIDANG') return m.kesekjenanId === scope.kesekjenanId;
    return (
      m.departmentId === scope.departmentId ||
      isPic(m, scope) ||
      coversAdmin(m, scope) ||
      coversFinance(m, scope)
    );
  },

  /** US-5.1, 5.7: draft, edit and upload versions — D, B, P. */
  'document:draft': (actor: Actor, scope: Scope) =>
    !!scope.periodActive && runsProker(actor.membership, scope),

  /** US-5.2, 5.6 AC1–2: submit, mark sent to Kaprodi, upload the signed PDF — Dept lead only. */
  'document:submit': (actor: Actor, scope: Scope) =>
    !!scope.periodActive && leadsDepartment(actor.membership, scope),

  /** US-5.3, 5.4: the covering Sekjen Adm or Sekjen Keu, never on their own document. */
  'document:review': (actor: Actor, scope: Scope) =>
    !!scope.periodActive &&
    !isAuthor(actor, scope) &&
    (coversAdmin(actor.membership, scope) || coversFinance(actor.membership, scope)),

  /** US-13.2 AC2: the covering Sekjen Keu verifies or returns each SPJ item. */
  'spj:verify': (actor: Actor, scope: Scope) =>
    !!scope.periodActive && !isAuthor(actor, scope) && coversFinance(actor.membership, scope),

  /** US-5.5: pengesahan by the Ketua, never on their own document. */
  'document:approve': (actor: Actor, scope: Scope) =>
    !!scope.periodActive && !isAuthor(actor, scope) && actor.membership?.roleGroup === 'KETUA',

  /** US-5.6 AC3: Dept lead or the covering Sekjen Adm. */
  'document:archive': (actor: Actor, scope: Scope) =>
    !!scope.periodActive &&
    (leadsDepartment(actor.membership, scope) || coversAdmin(actor.membership, scope)),
} satisfies Record<string, (actor: Actor, scope: Scope) => boolean>;

export type Action = keyof typeof RULES;

export function can(actor: Actor, action: Action, scope: Scope = {}): boolean {
  return RULES[action](actor, scope);
}

/**
 * US-8.2: `document:view` turned inside out, so a search can filter in SQL instead of row by row. A document
 * is visible when ANY listed condition matches it; `all` skips the filter. Kept next to the rule it mirrors;
 * policy.spec.ts checks both agree.
 */
export interface DocumentVisibility {
  all: boolean;
  /** Any member sees SIGNED and ARCHIVED documents. */
  finalStages: boolean;
  departmentId: string | null;
  picMembershipId: string | null;
  kesekjenanIds: string[];
}

/** `uncoveredKesekjenanIds`: kesekjenan no active holder of the actor's Sekjen Adm/Keu role covers. */
/** US-8.5 AC3 (and US-6): the Ketua and Sekjen Adm see every meeting, not only the ones they are invited to. */
export function seesAllMeetings(actor: Actor): boolean {
  const group = actor.membership?.roleGroup;
  return actor.isAdmin || group === 'KETUA' || group === 'SEKJEN_ADM';
}

export function documentVisibility(
  actor: Actor,
  uncoveredKesekjenanIds: readonly string[] = [],
): DocumentVisibility {
  const m = actor.membership;
  const none = {
    all: false,
    finalStages: false,
    departmentId: null,
    picMembershipId: null,
    kesekjenanIds: [],
  };
  if (actor.isAdmin || m?.roleGroup === 'KETUA') return { ...none, all: true };
  if (!m) return none;
  if (m.roleGroup === 'SEKJEN_BIDANG') {
    return { ...none, finalStages: true, kesekjenanIds: m.kesekjenanId ? [m.kesekjenanId] : [] };
  }
  const covering = m.roleGroup === 'SEKJEN_ADM' || m.roleGroup === 'SEKJEN_KEU';
  return {
    ...none,
    finalStages: true,
    departmentId: m.departmentId,
    picMembershipId: m.id,
    kesekjenanIds: covering
      ? [...(m.coversKesekjenanId ? [m.coversKesekjenanId] : []), ...uncoveredKesekjenanIds]
      : [],
  };
}
