import { PartyPopper } from 'lucide-react';
import { Link } from 'react-router';
import { formatDateTime } from '@/features/proker/labels';
import { useInternalEvents } from './internal-event-api';

/** US-14.3: the Mahasiswa TC home shows the next three IA events. */
export function UpcomingInternalEventsCard() {
  const events = useInternalEvents({ page: 1 }, 3);
  const items = events.data?.data ?? [];

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5">
      <Link to="/acara" className="flex items-center gap-2 text-lg font-bold hover:underline">
        <PartyPopper className="size-5 text-primary" aria-hidden="true" /> Acara internal
      </Link>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">Belum ada acara internal mendatang.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-2 text-sm">
              <Link to={`/acara/${e.id}`} className="truncate hover:underline">
                {e.name}
              </Link>
              <span className="shrink-0 text-muted-foreground">{formatDateTime(e.startsAt)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
