import { CircleCheck, Search } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { Pager } from '@/components/pager';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/auth-context';
import { ErrorText, selectClass } from '@/features/org/org-forms';
import { formatDateTime } from '@/features/proker/labels';
import { cn } from '@/lib/utils';
import {
  batchesLabel,
  isSrd,
  PROGRAM_STATUS_LABEL,
  programErrorMessage,
  usePrograms,
  useSessionCheckIn,
  type ProgramStatus,
} from './program-api';
import { ProgramForm } from './program-form';

/** US-15.2: programs for Mahasiswa TC; SRD also sees drafts and creates programs here. */
export function ProgramsPage() {
  const { state } = useAuth();
  const navigate = useNavigate();
  const [query, setQuery] = useState<{ status?: ProgramStatus; q?: string; page: number }>({
    page: 1,
  });
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const list = usePrograms(query);
  if (state.status !== 'authenticated') return null;
  const srd = isSrd(state.user);

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Program pengembangan</h1>
          <p className="text-muted-foreground">
            Pelatihan dan kelas dari Departemen SRD. Lulus dengan memenuhi batas kehadiran.
          </p>
        </div>
        {srd && !adding && <Button onClick={() => setAdding(true)}>Buat program</Button>}
      </div>
      {adding && (
        <ProgramForm
          onDone={(saved) => {
            setAdding(false);
            if (saved) void navigate(`/program/${saved.id}`);
          }}
        />
      )}
      <div className="flex flex-wrap gap-2">
        <form
          role="search"
          className="flex h-9 flex-[1_1_220px] items-center gap-2 rounded-lg border border-input bg-card px-3 text-muted-foreground"
          onSubmit={(e) => {
            e.preventDefault();
            setQuery((q) => ({ ...q, q: search.trim() || undefined, page: 1 }));
          }}
        >
          <Search className="size-4" aria-hidden="true" />
          <input
            type="search"
            aria-label="Cari program"
            placeholder="Cari nama program…"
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
            setQuery((q) => ({
              ...q,
              status: (e.target.value || undefined) as ProgramStatus | undefined,
              page: 1,
            }))
          }
        >
          <option value="">Status: Semua</option>
          {(Object.keys(PROGRAM_STATUS_LABEL) as ProgramStatus[])
            .filter((s) => srd || s !== 'DRAFT')
            .map((s) => (
              <option key={s} value={s}>
                {PROGRAM_STATUS_LABEL[s]}
              </option>
            ))}
        </select>
      </div>
      {list.isError && <ErrorText>{programErrorMessage(list.error)}</ErrorText>}
      {list.data?.data.length === 0 && (
        <p className="text-sm text-muted-foreground">Belum ada program.</p>
      )}
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {list.data?.data.map((p) => (
          <li key={p.id}>
            <Link
              to={`/program/${p.id}`}
              className="flex h-full flex-col gap-1 rounded-xl border border-border bg-card p-4 hover:bg-accent"
            >
              <p className="flex items-start justify-between gap-2 font-semibold">
                {p.name}
                <span className="shrink-0 rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-muted-foreground">
                  {PROGRAM_STATUS_LABEL[p.status]}
                </span>
              </p>
              <p className="text-sm text-muted-foreground">
                {batchesLabel(p.targetBatches)} · {p.sessions.length} sesi
                {p.selective && ' · selektif'}
              </p>
              <p className="mt-auto text-sm">
                Daftar s.d. <b>{formatDateTime(p.registrationClosesAt)}</b> WIB
              </p>
            </Link>
          </li>
        ))}
      </ul>
      <Pager meta={list.data?.meta} onPage={(page) => setQuery((q) => ({ ...q, page }))} />
    </section>
  );
}

/** US-15.3: the page the session QR opens; the participant confirms with one tap (no automatic POST). */
export function SessionCheckInPage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const token = params.get('t') ?? '';
  const checkIn = useSessionCheckIn(id);

  return (
    <section className="flex max-w-md flex-col gap-4">
      <h1 className="text-3xl font-bold tracking-tight">Presensi sesi</h1>
      {checkIn.isSuccess ? (
        <>
          <p className="flex items-center gap-2 rounded-xl bg-success/15 p-4 font-semibold text-success">
            <CircleCheck className="size-5" aria-hidden="true" /> Kehadiranmu sudah tercatat.
          </p>
          <Link
            to={`/program/${checkIn.data.programId}`}
            className="text-sm text-primary hover:underline"
          >
            Lihat progres programmu
          </Link>
        </>
      ) : !token ? (
        <ErrorText>Link presensi tidak lengkap. Pindai ulang QR di layar panitia.</ErrorText>
      ) : (
        <>
          <p className="text-muted-foreground">Tekan tombol di bawah untuk mencatat kehadiranmu.</p>
          <Button
            className="self-start"
            disabled={checkIn.isPending}
            onClick={() => checkIn.mutate(token)}
          >
            {checkIn.isPending ? 'Mencatat…' : 'Konfirmasi hadir'}
          </Button>
          {checkIn.isError && <ErrorText>{programErrorMessage(checkIn.error)}</ErrorText>}
        </>
      )}
    </section>
  );
}
