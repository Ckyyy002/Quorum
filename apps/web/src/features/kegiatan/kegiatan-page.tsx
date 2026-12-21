import { NavLink } from 'react-router';
import { InternalEventsPage } from '@/features/internal-event/internal-events-page';
import { ProgramsPage } from '@/features/program/programs-page';
import { cn } from '@/lib/utils';

export type KegiatanKind = 'all' | 'program' | 'acara';

const TABS: [to: string, label: string][] = [
  ['/kegiatan', 'Semua'],
  ['/kegiatan/program', 'Program SRD'],
  ['/kegiatan/acara', 'Acara internal'],
];

/**
 * One place for students to find and register for HMTC activities: SRD programs (US-15) and IA internal
 * events (US-20). Only the list is shared; each kind keeps its own API, rules and detail page.
 */
export function KegiatanPage({ kind }: { kind: KegiatanKind }) {
  return (
    <section className="flex flex-col gap-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Proker HMTC</h1>
        <p className="text-muted-foreground">
          Program pengembangan dan acara internal yang bisa kamu ikuti. Buka satu kegiatan untuk
          mendaftar.
        </p>
      </div>
      <nav aria-label="Jenis kegiatan" className="flex gap-1 border-b border-border">
        {TABS.map(([to, label]) => (
          <NavLink
            key={to}
            to={to}
            end
            className={({ isActive }) =>
              cn(
                '-mb-px border-b-2 px-3 py-2 text-sm font-semibold',
                isActive
                  ? 'border-navy text-foreground'
                  : 'border-transparent text-muted-foreground',
              )
            }
          >
            {label}
          </NavLink>
        ))}
      </nav>
      {kind !== 'acara' && <ProgramsPage />}
      {kind !== 'program' && <InternalEventsPage />}
    </section>
  );
}
