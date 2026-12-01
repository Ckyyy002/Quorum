/**
 * US-23.1, 23.2 design requests to Biro Creative Design (CMI): who may move a request where, the revision cap and
 * the deadline rule. Plain TypeScript: no Nest or Prisma.
 */
import { daysBefore } from '../../common/wib';

export const CMI_DEPARTMENT_CODE = 'CMI';
/** Biro codes inside CMI (decided by the user: the work is assigned by biro, US-23). */
export const CREATIVE_DESIGN_BIRO = 'CREATIVE_DESIGN';
export const SOCIAL_MEDIA_BIRO = 'SOSIAL_MEDIA';

export const DESIGN_KINDS = ['FEED', 'STORY', 'BANNER', 'VIDEO', 'LAINNYA'] as const;
export type DesignKind = (typeof DESIGN_KINDS)[number];

export const DESIGN_STATUSES = [
  'SUBMITTED',
  'ACCEPTED',
  'IN_PROGRESS',
  'AWAITING_APPROVAL',
  'REVISION',
  'DONE',
  'REJECTED',
] as const;
export type DesignStatus = (typeof DESIGN_STATUSES)[number];

/** Who is moving the request: Biro Creative Design, or the person who asked for it. */
export type DesignRole = 'CMI' | 'REQUESTER';

export const MAX_REVISIONS = 2;
/** US-23.1 (decided by the user): a request leaves CMI at least 3 days. */
export const MIN_LEAD_DAYS = 3;

/** The workflow as one table: from → to → who may make that move. */
const MOVES: Record<DesignStatus, Partial<Record<DesignStatus, DesignRole>>> = {
  SUBMITTED: { ACCEPTED: 'CMI', REJECTED: 'CMI' },
  ACCEPTED: { IN_PROGRESS: 'CMI', REJECTED: 'CMI' },
  IN_PROGRESS: { AWAITING_APPROVAL: 'CMI' },
  AWAITING_APPROVAL: { DONE: 'REQUESTER', REVISION: 'REQUESTER' },
  REVISION: { IN_PROGRESS: 'CMI' },
  DONE: {},
  REJECTED: {},
};

/** The moves `role` may make from `from`, for the buttons on the page. */
export const nextMoves = (from: DesignStatus, role: DesignRole): DesignStatus[] =>
  (Object.entries(MOVES[from]) as [DesignStatus, DesignRole][])
    .filter(([, who]) => who === role)
    .map(([to]) => to);

export interface MoveFacts {
  revisions: number;
  hasResult: boolean;
  hasDesigner: boolean;
  note?: string;
}

/**
 * Why `role` cannot move the request from `from` to `to`, with the status code to answer; null when it can.
 * 403 is someone moving a step that belongs to the other side; 409 a step the workflow does not have.
 */
export function moveProblem(
  from: DesignStatus,
  to: DesignStatus,
  role: DesignRole,
  facts: MoveFacts,
): { status: 400 | 403 | 409; message: string } | null {
  const owner = MOVES[from][to];
  if (!owner) return { status: 409, message: `Cannot move a request from ${from} to ${to}` };
  if (owner !== role) {
    return {
      status: 403,
      message:
        role === 'CMI' ? 'Only the requester decides on the design' : 'Only CMI moves this step',
    };
  }
  const noteless = (facts.note?.trim().length ?? 0) < 10;
  if (to === 'ACCEPTED' && !facts.hasDesigner) {
    return { status: 400, message: 'Assign a designer to accept the request' };
  }
  if (to === 'REJECTED' && noteless) {
    return { status: 400, message: 'A rejection needs a reason of at least 10 characters' };
  }
  if (to === 'AWAITING_APPROVAL' && !facts.hasResult) {
    return { status: 409, message: 'Upload the result before asking for approval' };
  }
  if (to === 'REVISION') {
    if (facts.revisions >= MAX_REVISIONS) {
      return { status: 409, message: `At most ${MAX_REVISIONS} revisions; approve the design` };
    }
    if (noteless) return { status: 400, message: 'Say what to change (at least 10 characters)' };
  }
  return null;
}

/** US-23.1 (400): the deadline must leave CMI at least 3 days (WIB days, today not counted). */
export function deadlineProblem(deadline: Date, today: Date): string | null {
  return daysBefore(deadline, MIN_LEAD_DAYS) < today
    ? `The deadline must be at least ${MIN_LEAD_DAYS} days from today`
    : null;
}

/** US-23.2: CMI uploads the result while it works on the request (also during a revision round). */
export const RESULT_STATUSES: readonly DesignStatus[] = ['ACCEPTED', 'IN_PROGRESS', 'REVISION'];
