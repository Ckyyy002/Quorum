/**
 * US-21 Departemen EA: partners, alumni, collaborations and relation requests. Plain TypeScript: no Nest or Prisma.
 */
import { dayHasPassed } from '../../common/wib';

/** The department whose functionaries keep the partner and alumni books (Department.code). */
export const EA_DEPARTMENT_CODE = 'EA';

export const PARTNER_KINDS = [
  'PERUSAHAAN',
  'KOMUNITAS',
  'ORMAWA',
  'INSTANSI',
  'MEDIA_PARTNER',
] as const;
export type PartnerKind = (typeof PARTNER_KINDS)[number];

export const COLLABORATION_KINDS = [
  'SPONSORSHIP',
  'MEDIA_PARTNER',
  'PEMBICARA',
  'KUNJUNGAN',
  'MOU',
] as const;
export type CollaborationKind = (typeof COLLABORATION_KINDS)[number];

export const COLLABORATION_STATUSES = [
  'PENJAJAKAN',
  'NEGOSIASI',
  'DISEPAKATI',
  'SELESAI',
  'BATAL',
] as const;
export type CollaborationStatus = (typeof COLLABORATION_STATUSES)[number];

export const REQUEST_STATUSES = ['DITERIMA', 'DIPROSES', 'TERPENUHI', 'TIDAK_TERPENUHI'] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

/** US-21.3: one step forward at a time; BATAL from any step that is not final. */
const COLLABORATION_NEXT: Record<CollaborationStatus, readonly CollaborationStatus[]> = {
  PENJAJAKAN: ['NEGOSIASI', 'BATAL'],
  NEGOSIASI: ['DISEPAKATI', 'BATAL'],
  DISEPAKATI: ['SELESAI', 'BATAL'],
  SELESAI: [],
  BATAL: [],
};

export const canMoveCollaboration = (from: CollaborationStatus, to: CollaborationStatus) =>
  COLLABORATION_NEXT[from].includes(to);

/** Collaborations that are still running; only these can be "ending soon". */
export const ACTIVE_COLLABORATION: readonly CollaborationStatus[] = [
  'PENJAJAKAN',
  'NEGOSIASI',
  'DISEPAKATI',
];

/** US-21.4: EA receives (DITERIMA), works on it (DIPROSES), then closes it either way. */
const REQUEST_NEXT: Record<RequestStatus, readonly RequestStatus[]> = {
  DITERIMA: ['DIPROSES', 'TIDAK_TERPENUHI'],
  DIPROSES: ['TERPENUHI', 'TIDAK_TERPENUHI'],
  TERPENUHI: [],
  TIDAK_TERPENUHI: [],
};

export const canMoveRequest = (from: RequestStatus, to: RequestStatus) =>
  REQUEST_NEXT[from].includes(to);

export const ENDING_SOON_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The latest end date that counts as "ending soon"; already-ended active ones are included (overdue). */
export const endingSoonCutoff = (now: Date) => new Date(now.getTime() + ENDING_SOON_DAYS * DAY_MS);

/** US-21.3: a running collaboration whose end date is within 30 days. Derived, never stored. */
export const endingSoon = (
  c: { status: CollaborationStatus; endDate: Date | null },
  now: Date,
): boolean =>
  ACTIVE_COLLABORATION.includes(c.status) &&
  !!c.endDate &&
  c.endDate.getTime() <= endingSoonCutoff(now).getTime();

/** A collaboration is with exactly one partner or one alumnus (a speaker is often an alumnus). */
export function counterpartProblem(partnerId?: string | null, alumnusId?: string | null) {
  return !!partnerId === !!alumnusId ? 'Give exactly one of partnerId or alumnusId' : null;
}

/** US-21.2: an alumnus contact may be stored only with their consent. */
export const contactProblem = (consentToContact: boolean, contact?: string | null) =>
  contact && !consentToContact ? 'contact can be stored only when consentToContact is true' : null;

/** US-21.4: a request for a day that is already over cannot be met. */
export const deadlineProblem = (deadline: Date, now: Date) =>
  dayHasPassed(deadline, now) ? 'deadline has already passed' : null;
