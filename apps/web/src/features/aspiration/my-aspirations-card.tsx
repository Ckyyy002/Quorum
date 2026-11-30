import { Megaphone } from 'lucide-react';
import { Link } from 'react-router';
import { useAspirations } from './aspiration-api';
import { StatusBadge } from './aspirations-page';

/** US-14.3: the Mahasiswa TC home shows my latest named aspirations and where to send a new one. */
export function MyAspirationsCard() {
  const mine = useAspirations({ page: 1 }, true);
  const latest = mine.data?.data.slice(0, 3) ?? [];

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5">
      <Link to="/aspirasi" className="flex items-center gap-2 text-lg font-bold hover:underline">
        <Megaphone className="size-5 text-primary" aria-hidden="true" /> Aspirasiku
      </Link>
      {latest.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Belum ada aspirasi. Sampaikan keluhan atau usulanmu ke Departemen SW lewat menu Aspirasi.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {latest.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-2 text-sm">
              <Link to={`/aspirasi/${a.id}`} className="truncate hover:underline">
                {a.title}
              </Link>
              <StatusBadge status={a.status} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
