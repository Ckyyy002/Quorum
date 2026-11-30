import { Search } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Pager } from '@/components/pager';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/features/auth/auth-context';
import { ErrorText, selectClass } from '@/features/org/org-forms';
import { formatDay, formatRupiah } from '@/features/proker/labels';
import { cn } from '@/lib/utils';
import {
  CATEGORY_LABEL,
  competitionErrorMessage,
  isRt,
  LEVEL_LABEL,
  STATUS_LABEL,
  useCompetitions,
  type Competition,
  type CompetitionCategory,
  type CompetitionLevel,
  type CompetitionQuery,
  type CompetitionStatus,
} from './competition-api';
import { CompetitionForm } from './competition-form';

export function CompetitionStatusBadge({ c }: { c: Competition }) {
  return (
    <span
      className={cn(
        'rounded-full px-2.5 py-0.5 text-xs font-semibold',
        c.archivedAt
          ? 'bg-muted text-muted-foreground'
          : c.status === 'OPEN'
            ? 'bg-success/15 text-success'
            : 'bg-destructive/10 text-destructive',
      )}
    >
      {c.archivedAt ? 'Diarsipkan' : STATUS_LABEL[c.status]}
    </span>
  );
}

/**
 * US-17.3: competitions for Mahasiswa TC, nearest deadline first. The page opens on "Buka" so closed ones
 * do not crowd the top; the API itself returns every status unless asked.
 */
export function CompetitionsPage() {
  const { state } = useAuth();
  const [query, setQuery] = useState<CompetitionQuery>({ status: 'OPEN', page: 1 });
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const list = useCompetitions(query);
  if (state.status !== 'authenticated') return null;
  const filter = (patch: Partial<CompetitionQuery>) =>
    setQuery((q) => ({ ...q, ...patch, page: 1 }));

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Info lomba</h1>
          <p className="text-muted-foreground">
            Lomba nasional dan internasional dari Departemen RT. Cari juga lomba yang sudah
            diarsipkan.
          </p>
        </div>
        {isRt(state.user) && !adding && (
          <Button onClick={() => setAdding(true)}>Tambah lomba</Button>
        )}
      </div>
      {adding && <CompetitionForm onDone={() => setAdding(false)} />}

      <div className="flex flex-wrap gap-2">
        <form
          role="search"
          className="flex h-9 flex-[1_1_220px] items-center gap-2 rounded-lg border border-input bg-card px-3 text-muted-foreground"
          onSubmit={(e) => {
            e.preventDefault();
            filter({ q: search.trim() || undefined });
          }}
        >
          <Search className="size-4" aria-hidden="true" />
          <input
            type="search"
            aria-label="Cari lomba"
            placeholder="Cari nama atau penyelenggara…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none"
          />
        </form>
        <select
          aria-label="Filter status"
          className={cn(selectClass, 'w-auto')}
          value={query.status ?? ''}
          onChange={(e) =>
            filter({ status: (e.target.value || undefined) as CompetitionStatus | undefined })
          }
        >
          <option value="">Status: Semua</option>
          {(Object.keys(STATUS_LABEL) as CompetitionStatus[]).map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter kategori"
          className={cn(selectClass, 'w-auto')}
          value={query.category ?? ''}
          onChange={(e) =>
            filter({ category: (e.target.value || undefined) as CompetitionCategory | undefined })
          }
        >
          <option value="">Kategori: Semua</option>
          {(Object.keys(CATEGORY_LABEL) as CompetitionCategory[]).map((k) => (
            <option key={k} value={k}>
              {CATEGORY_LABEL[k]}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter tingkat"
          className={cn(selectClass, 'w-auto')}
          value={query.level ?? ''}
          onChange={(e) =>
            filter({ level: (e.target.value || undefined) as CompetitionLevel | undefined })
          }
        >
          <option value="">Tingkat: Semua</option>
          {(Object.keys(LEVEL_LABEL) as CompetitionLevel[]).map((k) => (
            <option key={k} value={k}>
              {LEVEL_LABEL[k]}
            </option>
          ))}
        </select>
        <Input
          type="date"
          aria-label="Batas pendaftaran dari"
          className="h-9 w-40"
          onChange={(e) => filter({ deadlineFrom: e.target.value || undefined })}
        />
        <Input
          type="date"
          aria-label="Batas pendaftaran sampai"
          className="h-9 w-40"
          onChange={(e) => filter({ deadlineTo: e.target.value || undefined })}
        />
      </div>

      {list.isError && <ErrorText>{competitionErrorMessage(list.error)}</ErrorText>}
      {list.data?.data.length === 0 && (
        <p className="text-sm text-muted-foreground">Tidak ada lomba yang cocok.</p>
      )}
      {!!list.data?.data.length && (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {list.data.data.map((c) => (
            <li key={c.id}>
              <Link
                to={`/lomba/${c.id}`}
                className="flex h-full flex-col gap-1 rounded-xl border border-border bg-card p-4 hover:bg-accent"
              >
                <p className="flex items-start justify-between gap-2 font-semibold">
                  {c.name} <CompetitionStatusBadge c={c} />
                </p>
                <p className="text-sm text-muted-foreground">{c.organizer}</p>
                <p className="text-sm">
                  {CATEGORY_LABEL[c.category]} · {LEVEL_LABEL[c.level]}
                </p>
                <p className="mt-auto text-sm">
                  Daftar s.d. <b>{formatDay(c.registrationDeadline)}</b> ·{' '}
                  {c.fee === 0 ? 'Gratis' : formatRupiah(c.fee)}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Pager meta={list.data?.meta} onPage={(page) => setQuery((q) => ({ ...q, page }))} />
    </section>
  );
}
