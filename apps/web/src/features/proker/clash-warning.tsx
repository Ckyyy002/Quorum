import { TriangleAlert } from 'lucide-react';
import { Link } from 'react-router';
import type { EventClash } from './proker-api';

/** US-8.5 AC4: the event day is shared with other proker. Saved anyway; this only informs. */
export function ClashWarning({ clashes }: { clashes: EventClash[] }) {
  if (clashes.length === 0) return null;
  return (
    <div
      role="status"
      className="flex gap-3 rounded-xl border border-late-foreground/30 bg-late/10 p-4 text-sm"
    >
      <TriangleAlert className="size-5 shrink-0 text-late-foreground" aria-hidden />
      <div>
        <p className="font-semibold">Tanggal acara bentrok dengan proker lain</p>
        <ul className="mt-1 list-disc pl-5">
          {clashes.map((c) => (
            <li key={c.id}>
              <Link to={`/proker/${c.id}`} className="hover:underline">
                {c.name}
              </Link>{' '}
              <span className="text-muted-foreground">({c.department.name})</span>
            </li>
          ))}
        </ul>
        <p className="mt-1 text-muted-foreground">Perubahan tetap tersimpan.</p>
      </div>
    </div>
  );
}
