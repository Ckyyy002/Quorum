import { Users } from 'lucide-react';
import { Link } from 'react-router';
import { formatDateTime } from '@/features/proker/labels';
import { useCommunityEvents } from './community-api';

/** US-14.3: the Mahasiswa TC home shows the next three community events. */
export function UpcomingEventsCard() {
  const events = useCommunityEvents({ page: 1 }, 3);
  const items = events.data?.data ?? [];

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5">
      <Link to="/komunitas" className="flex items-center gap-2 text-lg font-bold hover:underline">
        <Users className="size-5 text-primary" aria-hidden="true" /> Acara komunitas
      </Link>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">Belum ada acara komunitas mendatang.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-2 text-sm">
              <Link to={`/komunitas/acara/${e.id}`} className="truncate hover:underline">
                {e.title}
              </Link>
              <span className="shrink-0 text-muted-foreground">{formatDateTime(e.startsAt)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
