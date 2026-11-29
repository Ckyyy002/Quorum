import { deadlineState } from './deadlines';
import type { DocumentStatus, DocumentType } from './document-workflow';

interface TrackedDocument {
  id: string;
  type: DocumentType;
  status: DocumentStatus;
  deadlines: { step: string; dueDate: Date; doneAt: Date | null }[];
}

export interface TrackerInput {
  eventDate: Date | null;
  documents: TrackedDocument[];
}

/**
 * US-8.4: one row of the tracker (replaces the "SPS Tracker Proposal, SPJ, LPJ" sheet). `nextDeadline` is the
 * earliest step not done yet, so a late one still shows first; `late` is true when any step is LATE.
 */
export function trackerRow(proker: TrackerInput, now: Date) {
  const stage = (type: DocumentType) => {
    const doc = proker.documents.find((d) => d.type === type);
    return doc ? { id: doc.id, status: doc.status } : null;
  };
  const deadlines = proker.documents.flatMap((d) => d.deadlines);
  const open = deadlines
    .filter((d) => !d.doneAt)
    .sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());
  const next = open[0];
  return {
    proposal: stage('PROPOSAL'),
    lpj: stage('LPJ'),
    nextDeadline: next ? { step: next.step, dueDate: next.dueDate } : null,
    late: deadlines.some((d) => deadlineState(d, now) === 'LATE'),
  };
}

export type TrackerRow = ReturnType<typeof trackerRow>;

type Sortable = TrackerRow & { eventDate: Date | null };

const ascending = (x: number, y: number) => (x === y ? 0 : x < y ? -1 : 1);
const dueOf = (r: Sortable) => r.nextDeadline?.dueDate.getTime() ?? Infinity;
const eventOf = (r: Sortable) => r.eventDate?.getTime() ?? Infinity;

/** Nearest open deadline first; rows without one go last, ordered by event day. */
export function compareTrackerRows(a: Sortable, b: Sortable): number {
  return ascending(dueOf(a), dueOf(b)) || ascending(eventOf(a), eventOf(b));
}

/** A tracker row as the CSV export needs it: the proker columns plus `trackerRow`. */
export interface TrackerCsvRow extends TrackerRow {
  name: string;
  status: string;
  eventDate: Date | null;
  department: { name: string };
}

const CSV_HEADER = [
  'Proker',
  'Departemen',
  'Tanggal acara',
  'Status proker',
  'Proposal',
  'LPJ',
  'Langkah berikutnya',
  'Tenggat berikutnya',
  'Terlambat',
];

/**
 * One CSV cell. Quotes when needed (RFC 4180), and a leading `= + - @` gets a `'` so a spreadsheet shows the
 * text instead of running it as a formula (CSV injection: a proker name is user input).
 */
export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** US-8.4 AC1 (CSV export). `day` formats a WIB day; the BOM makes Excel read the file as UTF-8. */
export function trackerCsv(rows: readonly TrackerCsvRow[], day: (d: Date) => string): string {
  const lines = rows.map((r) =>
    [
      r.name,
      r.department.name,
      r.eventDate ? day(r.eventDate) : '',
      r.status,
      r.proposal?.status ?? '',
      r.lpj?.status ?? '',
      r.nextDeadline?.step ?? '',
      r.nextDeadline ? day(r.nextDeadline.dueDate) : '',
      r.late ? 'ya' : 'tidak',
    ].map(csvCell),
  );
  return '﻿' + [CSV_HEADER, ...lines].map((cells) => cells.join(',')).join('\r\n') + '\r\n';
}
