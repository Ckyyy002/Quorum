import { Trophy } from 'lucide-react';
import { Link } from 'react-router';
import { formatDay } from '@/features/proker/labels';
import { useCompetitions } from './competition-api';

/** US-14.3: the Mahasiswa TC home shows the three open competitions whose registration closes first. */
export function UpcomingCompetitionsCard() {
  const open = useCompetitions({ status: 'OPEN', page: 1 }, 3);
  const items = open.data?.data ?? [];

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5">
      <Link to="/lomba" className="flex items-center gap-2 text-lg font-bold hover:underline">
        <Trophy className="size-5 text-primary" aria-hidden="true" /> Lomba terdekat
      </Link>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">Belum ada lomba yang sedang buka.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-2 text-sm">
              <Link to={`/lomba/${c.id}`} className="truncate hover:underline">
                {c.name}
              </Link>
              <span className="shrink-0 text-muted-foreground">
                s.d. {formatDay(c.registrationDeadline)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
