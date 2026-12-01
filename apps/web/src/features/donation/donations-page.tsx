import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Pager } from '@/components/pager';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/auth-context';
import { ErrorText } from '@/features/org/org-forms';
import { formatDay, formatRupiah } from '@/features/proker/labels';
import { cn } from '@/lib/utils';
import {
  DONATION_STATUS_LABEL,
  donationErrorMessage,
  managesDrives,
  useDrives,
  useMyDonations,
  type Drive,
  type DriveStatus,
} from './donation-api';
import { DriveForm } from './donation-forms';

/** Collected vs target, as a bar with the numbers next to it. */
export function Progress({ drive }: { drive: Drive }) {
  return (
    <div className="flex flex-col gap-1">
      <div
        className="h-2 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-valuenow={drive.percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Dana terkumpul"
      >
        <div className="h-full bg-success" style={{ width: `${drive.percent}%` }} />
      </div>
      <p className="text-sm">
        <b>{formatRupiah(drive.collected)}</b>
        <span className="text-muted-foreground">
          {' '}
          dari {formatRupiah(drive.target)} ({drive.percent} %)
        </span>
      </p>
    </div>
  );
}

/** US-22: open drives first; the Kadep/Sekdep SSD opens new ones here; "Donasiku" below. */
export function DonationsPage() {
  const { state } = useAuth();
  const navigate = useNavigate();
  const [status, setStatus] = useState<DriveStatus>('OPEN');
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const drives = useDrives({ status, page });
  if (state.status !== 'authenticated') return null;

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Galang dana</h1>
          <p className="text-muted-foreground">
            Penggalangan dana Departemen SSD. Hanya donasi yang sudah diverifikasi SSD yang
            dihitung.
          </p>
        </div>
        {managesDrives(state.user) && !adding && (
          <Button onClick={() => setAdding(true)}>Buka penggalangan</Button>
        )}
      </div>
      {adding && (
        <DriveForm
          onDone={(saved) => {
            setAdding(false);
            if (saved) void navigate(`/donasi/${saved.id}`);
          }}
        />
      )}
      <div role="tablist" className="flex gap-1 border-b border-border">
        {(['OPEN', 'CLOSED'] as const).map((s) => (
          <button
            key={s}
            type="button"
            role="tab"
            aria-selected={status === s}
            onClick={() => {
              setStatus(s);
              setPage(1);
            }}
            className={cn(
              '-mb-px border-b-2 px-3 py-2 text-sm font-semibold',
              status === s
                ? 'border-navy text-foreground'
                : 'border-transparent text-muted-foreground',
            )}
          >
            {s === 'OPEN' ? 'Sedang dibuka' : 'Sudah ditutup'}
          </button>
        ))}
      </div>
      {drives.isError && <ErrorText>{donationErrorMessage(drives.error)}</ErrorText>}
      {drives.data?.data.length === 0 && (
        <p className="text-sm text-muted-foreground">Belum ada penggalangan dana.</p>
      )}
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {drives.data?.data.map((d) => (
          <li key={d.id}>
            <Link
              to={`/donasi/${d.id}`}
              className="flex h-full flex-col gap-2 rounded-xl border border-border bg-card p-4 hover:bg-accent"
            >
              <p className="font-semibold">{d.title}</p>
              <p className="text-sm text-muted-foreground">
                {formatDay(d.startsOn)} – {formatDay(d.endsOn)}
              </p>
              <div className="mt-auto">
                <Progress drive={d} />
              </div>
            </Link>
          </li>
        ))}
      </ul>
      <Pager meta={drives.data?.meta} onPage={setPage} />
      <MyDonations />
    </section>
  );
}

/** Every donation I reported, with SSD's decision and reason. */
function MyDonations() {
  const [page, setPage] = useState(1);
  const mine = useMyDonations(page);
  if (!mine.data?.data.length) return null;
  return (
    <div className="flex flex-col gap-2">
      <h2 className="text-xl font-bold">Donasiku</h2>
      <ul className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card text-sm">
        {mine.data.data.map((d) => (
          <li key={d.id} className="flex flex-wrap justify-between gap-2 px-4 py-2">
            <span>
              {d.drive && (
                <Link to={`/donasi/${d.drive.id}`} className="font-semibold hover:underline">
                  {d.drive.title}
                </Link>
              )}{' '}
              · {formatRupiah(d.amount)} · {formatDay(d.transferredOn)}
              {d.anonymous && <span className="text-muted-foreground"> · anonim</span>}
            </span>
            <span
              className={
                d.status === 'REJECTED'
                  ? 'text-destructive'
                  : d.status === 'VERIFIED'
                    ? 'text-success'
                    : 'text-muted-foreground'
              }
            >
              {DONATION_STATUS_LABEL[d.status]}
              {d.reason && `: ${d.reason}`}
            </span>
          </li>
        ))}
      </ul>
      <Pager meta={mine.data.meta} onPage={setPage} />
    </div>
  );
}
