import { GraduationCap } from 'lucide-react';
import { Link } from 'react-router';
import { formatDay } from '@/features/proker/labels';
import { usePrograms } from './program-api';

/** US-14.3: the Mahasiswa TC home shows three published SRD programs. */
export function OpenProgramsCard() {
  const programs = usePrograms({ status: 'PUBLISHED', page: 1 }, 3);
  const items = programs.data?.data ?? [];

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5">
      <Link to="/program" className="flex items-center gap-2 text-lg font-bold hover:underline">
        <GraduationCap className="size-5 text-primary" aria-hidden="true" /> Program SRD
      </Link>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">Belum ada program yang dibuka.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2 text-sm">
              <Link to={`/program/${p.id}`} className="truncate hover:underline">
                {p.name}
              </Link>
              <span className="shrink-0 text-muted-foreground">
                daftar s.d. {formatDay(p.registrationClosesAt)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
