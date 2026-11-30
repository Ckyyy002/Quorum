import { CalendarDays, CircleCheck, MapPin } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { Pager } from '@/components/pager';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/auth-context';
import { ErrorText } from '@/features/org/org-forms';
import { formatDateTime } from '@/features/proker/labels';
import { cn } from '@/lib/utils';
import {
  AUDIENCE_LABEL,
  internalEventErrorMessage,
  isIa,
  useEventCheckIn,
  useInternalEvents,
} from './internal-event-api';
import { InternalEventForm } from './internal-event-form';

/** US-20.2: IA's internal events, upcoming or past. IA also sees and creates drafts. */
export function InternalEventsPage() {
  const { state } = useAuth();
  const [past, setPast] = useState(false);
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const events = useInternalEvents({ past, page });
  if (state.status !== 'authenticated') return null;

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Acara internal</h1>
          <p className="text-muted-foreground">
            Acara Departemen IA untuk fungsionaris dan mahasiswa TC. Daftar di sini, presensi dengan
            QR.
          </p>
        </div>
        {isIa(state.user) && !adding && <Button onClick={() => setAdding(true)}>Buat acara</Button>}
      </div>
      {adding && <InternalEventForm onDone={() => setAdding(false)} />}
      <div role="tablist" className="flex gap-1 border-b border-border">
        {(
          [
            [false, 'Mendatang'],
            [true, 'Sudah lewat'],
          ] as const
        ).map(([value, label]) => (
          <button
            key={label}
            type="button"
            role="tab"
            aria-selected={past === value}
            onClick={() => {
              setPast(value);
              setPage(1);
            }}
            className={cn(
              '-mb-px border-b-2 px-3 py-2 text-sm font-semibold',
              past === value
                ? 'border-navy text-foreground'
                : 'border-transparent text-muted-foreground',
            )}
          >
            {label}
          </button>
        ))}
      </div>
      {events.isError && <ErrorText>{internalEventErrorMessage(events.error)}</ErrorText>}
      {events.data?.data.length === 0 && (
        <p className="text-sm text-muted-foreground">Belum ada acara.</p>
      )}
      {!!events.data?.data.length && (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {events.data.data.map((e) => (
            <li key={e.id}>
              <Link
                to={`/acara/${e.id}`}
                className="flex h-full flex-col gap-1 rounded-xl border border-border bg-card p-4 hover:bg-accent"
              >
                <p className="flex items-start justify-between gap-2 font-semibold">
                  {e.name}
                  {e.status === 'DRAFT' && (
                    <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs text-muted-foreground">
                      Draf
                    </span>
                  )}
                </p>
                <p className="text-sm text-muted-foreground">{AUDIENCE_LABEL[e.audience]}</p>
                <p className="mt-auto flex items-center gap-1.5 text-sm">
                  <CalendarDays className="size-4 text-muted-foreground" aria-hidden="true" />
                  {formatDateTime(e.startsAt)}
                </p>
                <p className="flex items-center gap-1.5 text-sm">
                  <MapPin className="size-4 text-muted-foreground" aria-hidden="true" />
                  {e.place}
                </p>
                <p className="text-sm text-muted-foreground">
                  {e.registered} terdaftar
                  {e.seatsLeft !== null && ` · sisa ${e.seatsLeft} kursi`}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Pager meta={events.data?.meta} onPage={setPage} />
    </section>
  );
}

/** US-20.3: where the QR's link lands; the person confirms with a button (no automatic POST). */
export function InternalEventCheckInPage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const token = params.get('t') ?? '';
  const checkIn = useEventCheckIn(id);

  return (
    <section className="flex max-w-md flex-col gap-4">
      <h1 className="text-3xl font-bold tracking-tight">Presensi acara</h1>
      {checkIn.isSuccess ? (
        <p className="flex items-center gap-2 rounded-xl bg-success/15 p-4 font-semibold text-success">
          <CircleCheck className="size-5" aria-hidden="true" /> Kehadiranmu sudah tercatat.
        </p>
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
          {checkIn.isError && <ErrorText>{internalEventErrorMessage(checkIn.error)}</ErrorText>}
        </>
      )}
      <Link to={`/acara/${id}`} className="text-sm text-primary hover:underline">
        Lihat detail acara
      </Link>
    </section>
  );
}
