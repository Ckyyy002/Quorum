/**
 * US-20 internal events of Departemen IA: schedule, audience, registration and the attendance recap.
 * Plain TypeScript: no Nest or Prisma. The QR token rules are the meeting ones (meeting/domain/attendance-rules).
 */
export const IA_DEPARTMENT_CODE = 'IA';

export const EVENT_AUDIENCES = ['FUNGSIONARIS', 'FUNGSIONARIS_DAN_MAHASISWA'] as const;
export type EventAudience = (typeof EVENT_AUDIENCES)[number];

/** US-20.2: a functionary fits every audience; a verified student only the open one. */
export const inAudience = (audience: EventAudience, isFunctionary: boolean): boolean =>
  isFunctionary || audience === 'FUNGSIONARIS_DAN_MAHASISWA';

export interface Schedule {
  startsAt: Date;
  endsAt: Date;
  registrationDeadline: Date;
}

/** US-20.1 (400): end after start, registration closing no later than the start, and not over already. */
export function scheduleProblem(s: Schedule, now: Date): string | null {
  if (s.endsAt <= s.startsAt) return 'endsAt must be after startsAt';
  if (s.registrationDeadline > s.startsAt) return 'registrationDeadline must not be after startsAt';
  if (s.endsAt <= now) return 'The event has already ended';
  return null;
}

/** US-20.1 (409): a quota below the people already registered would cancel someone silently. */
export const quotaProblem = (quota: number | null, registered: number): string | null =>
  quota !== null && quota < registered
    ? `${registered} people are registered already; the quota cannot be lower`
    : null;

/** US-20.2 (409): why this person cannot register now, or null. Checked inside the locking transaction. */
export function registerProblem(
  e: { registrationDeadline: Date; quota: number | null },
  registered: number,
  now: Date,
): string | null {
  if (now > e.registrationDeadline) return 'Registration has closed';
  if (e.quota !== null && registered >= e.quota) return 'The event is full';
  return null;
}

/** US-20.2 (409): cancelling is allowed until the registration deadline. */
export const cancelProblem = (deadline: Date, now: Date): string | null =>
  now > deadline ? 'Registration has closed; it can no longer be cancelled' : null;

/** US-20.3 (409): attendance opens for a published event, from 30 minutes before it starts (as for meetings). */
export function openAttendanceProblem(
  e: { status: 'DRAFT' | 'PUBLISHED'; startsAt: Date },
  now: Date,
  earlyMs: number,
): string | null {
  if (e.status !== 'PUBLISHED') return 'Publish the event first';
  if (now.getTime() < e.startsAt.getTime() - earlyMs) {
    return 'Attendance opens 30 minutes before the event';
  }
  return null;
}

export interface RecapRow {
  department: string | null;
  batchYear: number | null;
  attended: boolean;
}

export interface RecapLine {
  label: string;
  registered: number;
  attended: number;
}

const NO_DEPARTMENT = 'Tanpa departemen';
const NO_BATCH = 'Tidak diketahui';

function group(rows: readonly RecapRow[], key: (r: RecapRow) => string): RecapLine[] {
  const lines = new Map<string, RecapLine>();
  for (const r of rows) {
    const label = key(r);
    const line = lines.get(label) ?? { label, registered: 0, attended: 0 };
    line.registered += 1;
    if (r.attended) line.attended += 1;
    lines.set(label, line);
  }
  return [...lines.values()].sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * US-20.3: registered vs attended per department (from the active jabatan; students have none) and per batch
 * (from the Mahasiswa TC verification; functionaries without one count as unknown).
 */
export function attendanceRecap(rows: readonly RecapRow[]) {
  return {
    total: { registered: rows.length, attended: rows.filter((r) => r.attended).length },
    byDepartment: group(rows, (r) => r.department ?? NO_DEPARTMENT),
    byBatch: group(rows, (r) => (r.batchYear === null ? NO_BATCH : String(r.batchYear))),
  };
}
