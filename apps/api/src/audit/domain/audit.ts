/**
 * US-12.1 audit diff. Plain TypeScript: no Nest or Prisma.
 */

/** Bookkeeping columns that change on every write and say nothing about the change itself. */
const IGNORED = new Set(['id', 'createdAt', 'updatedAt', 'updatedById', 'createdById']);

type Json = Record<string, unknown>;

/** Dates become ISO strings, the same way they would leave the API, so the stored JSON is plain. */
const plain = (value: object | null): Json | null =>
  value === null ? null : (JSON.parse(JSON.stringify(value)) as Json);

/**
 * The fields that differ between two snapshots, as `{ before, after }`. A create keeps every field of `after`
 * (before null); a delete keeps every field of `before` (after null). Bookkeeping columns are dropped.
 */
export function changes(
  before: object | null,
  after: object | null,
): { before: Json | null; after: Json | null } {
  const b = plain(before);
  const a = plain(after);
  const keys = new Set([...Object.keys(b ?? {}), ...Object.keys(a ?? {})]);
  const pick = (from: Json | null, only: string[]) =>
    from && Object.fromEntries(only.map((k) => [k, from[k] ?? null]));
  const changed = [...keys].filter(
    (k) => !IGNORED.has(k) && (!b || !a || JSON.stringify(b[k]) !== JSON.stringify(a[k])),
  );
  return { before: pick(b, changed), after: pick(a, changed) };
}
