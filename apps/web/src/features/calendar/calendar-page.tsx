import { ChevronLeft, ChevronRight, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { MEETING_TYPE_LABEL } from '@/features/meeting/meeting-api';
import { ErrorText, selectClass } from '@/features/org/org-forms';
import { dayInput } from '@/features/proker/labels';
import { FilterField } from '@/features/search/filter-bar';
import { UnitFilters, type UnitFilterValues } from '@/features/search/unit-filters';
import { cn } from '@/lib/utils';
import { useCalendar, type CalendarData, type CalendarKind } from './calendar-api';
import { addDays, monthGrid, shiftMonth, weekDays } from './calendar-dates';

type View = 'month' | 'week';
type Filters = UnitFilterValues & { kind?: CalendarKind };

const WEEKDAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const WIB = 'Asia/Jakarta';
const today = () => dayInput(new Date().toISOString());
const monthTitle = (ymd: string) =>
  new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${ymd}T00:00:00Z`),
  );
const shortDay = (ymd: string) =>
  new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
    new Date(`${ymd}T00:00:00Z`),
  );
const time = (iso: string) =>
  new Intl.DateTimeFormat('id-ID', { timeStyle: 'short', timeZone: WIB }).format(new Date(iso));

/** One day's entries, keyed by WIB day: proker by event day, meetings by the day they start. */
function byDay(data: CalendarData | undefined) {
  const days = new Map<
    string,
    { prokers: CalendarData['prokers']; meetings: CalendarData['meetings'] }
  >();
  const slot = (ymd: string) => {
    let entry = days.get(ymd);
    if (!entry) days.set(ymd, (entry = { prokers: [], meetings: [] }));
    return entry;
  };
  data?.prokers.forEach((p) => slot(dayInput(p.eventDate)).prokers.push(p));
  data?.meetings.forEach((m) => slot(dayInput(m.startsAt)).meetings.push(m));
  return days;
}

/**
 * US-8.5: month and week views of proker event days and meetings. The API decides which meetings I see
 * (AC3) and which days clash (AC2, counted over the whole cabinet, so a filter never hides a clash).
 */
export function CalendarPage() {
  const [view, setView] = useState<View>('month');
  const [anchor, setAnchor] = useState(today);
  const [filters, setFilters] = useState<Filters>({});
  const days = view === 'month' ? monthGrid(anchor) : weekDays(anchor);
  // The grids always hold 42 or 7 days; the fallback only satisfies noUncheckedIndexedAccess.
  const first = days[0] ?? anchor;
  const last = days.at(-1) ?? anchor;
  const calendar = useCalendar({ from: first, to: last, ...filters });
  const entries = byDay(calendar.data);
  const clashes = new Set(calendar.data?.clashDays.map(dayInput));
  const month = anchor.slice(0, 7);
  const now = today();

  const move = (n: number) =>
    setAnchor(view === 'month' ? shiftMonth(anchor, n) : addDays(anchor, 7 * n));
  const title =
    view === 'month'
      ? monthTitle(anchor)
      : `${shortDay(first)} – ${shortDay(last)} ${last.slice(0, 4)}`;

  return (
    <section className="flex flex-col gap-5">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Kalender kabinet</h1>
        <p className="text-muted-foreground">
          Tanggal acara proker dan rapat yang mengundangmu. Hari dengan lebih dari satu acara proker
          ditandai bentrok.
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <UnitFilters
          value={filters}
          onChange={(patch) => setFilters((f) => ({ ...f, ...patch }))}
          eventRange={false}
        />
        <FilterField label="Jenis">
          <select
            className={selectClass}
            value={filters.kind ?? ''}
            onChange={(e) =>
              setFilters((f) => ({
                ...f,
                kind: (e.target.value || undefined) as CalendarKind | undefined,
              }))
            }
          >
            <option value="">Proker &amp; rapat</option>
            <option value="PROKER">Proker</option>
            <option value="MEETING">Rapat</option>
          </select>
        </FilterField>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" aria-label="Sebelumnya" onClick={() => move(-1)}>
            <ChevronLeft />
          </Button>
          <Button variant="outline" onClick={() => setAnchor(today())}>
            Hari ini
          </Button>
          <Button variant="outline" size="icon" aria-label="Berikutnya" onClick={() => move(1)}>
            <ChevronRight />
          </Button>
          <h2 className="ml-2 text-xl font-bold capitalize">{title}</h2>
        </div>
        <div
          role="group"
          aria-label="Tampilan"
          className="flex rounded-lg border border-border p-0.5"
        >
          {(['month', 'week'] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => setView(v)}
              className={cn(
                'rounded-md px-3 py-1 text-sm font-semibold',
                view === v ? 'bg-navy text-[#fdfaf0]' : 'text-muted-foreground hover:bg-muted',
              )}
            >
              {v === 'month' ? 'Bulan' : 'Minggu'}
            </button>
          ))}
        </div>
      </div>

      {calendar.isError && <ErrorText>Gagal memuat kalender.</ErrorText>}

      <div className="overflow-x-auto">
        <div className="grid min-w-[56rem] grid-cols-7 overflow-hidden rounded-xl border border-border bg-card">
          {WEEKDAYS.map((d) => (
            <div
              key={d}
              className="border-b border-border px-2 py-1.5 text-xs font-semibold text-muted-foreground"
            >
              {d}
            </div>
          ))}
          {days.map((ymd) => {
            const entry = entries.get(ymd);
            const clash = clashes.has(ymd);
            return (
              <div
                key={ymd}
                className={cn(
                  'flex flex-col gap-1 border-b border-r border-border p-1.5 [&:nth-child(7n)]:border-r-0',
                  view === 'month' ? 'min-h-28' : 'min-h-72',
                  view === 'month' &&
                    ymd.slice(0, 7) !== month &&
                    'bg-muted/40 text-muted-foreground',
                  clash && 'bg-late/10',
                )}
              >
                <div className="flex items-center justify-between text-xs">
                  <span
                    className={cn(
                      'flex size-6 items-center justify-center rounded-full font-semibold',
                      ymd === now && 'bg-navy text-[#fdfaf0]',
                    )}
                  >
                    {Number(ymd.slice(8))}
                  </span>
                  {clash && (
                    <span
                      className="flex items-center gap-1 font-semibold text-late-foreground"
                      title="Lebih dari satu acara proker di hari ini"
                    >
                      <TriangleAlert className="size-3.5" aria-hidden />
                      Bentrok
                    </span>
                  )}
                </div>
                {entry?.prokers.map((p) => (
                  <Link
                    key={p.id}
                    to={`/proker/${p.id}`}
                    title={`${p.name} · ${p.department.name}`}
                    className="truncate rounded bg-chart-1/15 px-1.5 py-0.5 text-xs font-semibold text-chart-1 hover:underline"
                  >
                    {p.name}
                    {view === 'week' && (
                      <span className="block font-normal">{p.department.name}</span>
                    )}
                  </Link>
                ))}
                {entry?.meetings.map((m) => (
                  <Link
                    key={m.id}
                    to={`/rapat/${m.id}`}
                    title={`${MEETING_TYPE_LABEL[m.type]} · ${m.location}`}
                    className="truncate rounded bg-muted px-1.5 py-0.5 text-xs hover:underline"
                  >
                    <span className="tabular-nums">{time(m.startsAt)}</span> {m.title}
                    {view === 'week' && (
                      <span className="block text-muted-foreground">{m.location}</span>
                    )}
                  </Link>
                ))}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
