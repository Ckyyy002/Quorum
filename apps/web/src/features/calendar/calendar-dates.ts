/**
 * Calendar arithmetic on `YYYY-MM-DD` WIB days. The strings are read as UTC midnights only to count days,
 * so the browser's own time zone never shifts a day.
 */
const DAY_MS = 24 * 60 * 60 * 1000;

const toTime = (ymd: string) => Date.parse(`${ymd}T00:00:00Z`);
const fromTime = (t: number) => new Date(t).toISOString().slice(0, 10);

export const addDays = (ymd: string, n: number) => fromTime(toTime(ymd) + n * DAY_MS);

/** Monday on or before the day: Indonesian calendars start the week on Monday. */
export function mondayOf(ymd: string): string {
  const weekday = new Date(toTime(ymd)).getUTCDay(); // 0 = Sunday
  return addDays(ymd, -((weekday + 6) % 7));
}

export const daysFrom = (start: string, count: number) =>
  Array.from({ length: count }, (_, i) => addDays(start, i));

/** Six weeks from the Monday before the 1st: every month fits, and the grid never changes height. */
export const monthGrid = (ymd: string) => daysFrom(mondayOf(`${ymd.slice(0, 7)}-01`), 42);

export const weekDays = (ymd: string) => daysFrom(mondayOf(ymd), 7);

/** The first day of the month `n` months away, for the month view's prev/next buttons. */
export function shiftMonth(ymd: string, n: number): string {
  const d = new Date(toTime(`${ymd.slice(0, 7)}-01`));
  d.setUTCMonth(d.getUTCMonth() + n);
  return fromTime(d.getTime());
}
