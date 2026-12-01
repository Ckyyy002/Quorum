import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { Pager } from '@/components/pager';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/features/auth/auth-context';
import { downloadEvidence } from '@/features/evidence/evidence';
import { ErrorText, selectClass } from '@/features/org/org-forms';
import { formatDay, formatRupiah } from '@/features/proker/labels';
import { cn } from '@/lib/utils';
import {
  DONATION_STATUS_LABEL,
  donationErrorMessage,
  isSsd,
  managesDrives,
  useCloseDrive,
  useDecide,
  usePosterUrl,
  useQueue,
  useReport,
  type Donation,
  type DonationStatus,
  type Drive,
} from './donation-api';
import { DisbursementForm, DonateForm, DriveForm } from './donation-forms';
import { Progress } from './donations-page';

/** US-22: one drive — donate, read the transparency report; SSD verifies and the Kadep/Sekdep disburses here. */
export function DrivePage() {
  const { id = '' } = useParams();
  const { state } = useAuth();
  const [page, setPage] = useState(1);
  const report = useReport(id, page);
  const [mode, setMode] = useState<'donate' | 'edit' | 'disburse' | null>(null);
  const close = useCloseDrive(id);
  // Shown after a donation is reported: it stays PENDING and invisible in the report until SSD verifies it.
  const [sent, setSent] = useState(false);
  const d = report.data?.drive;
  const posterUrl = usePosterUrl(id, d?.poster?.id);
  if (state.status !== 'authenticated') return null;
  const lead = managesDrives(state.user);
  const done = () => setMode(null);

  return (
    <section className="flex flex-col gap-6">
      <Link to="/donasi" className="flex items-center gap-1 text-sm text-muted-foreground">
        <ArrowLeft className="size-4" aria-hidden="true" /> Galang dana
      </Link>
      {report.isError && <ErrorText>{donationErrorMessage(report.error)}</ErrorText>}
      {d && mode === 'edit' && <DriveForm current={d} onDone={done} />}
      {d && mode !== 'edit' && (
        <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_260px]">
          <div className="flex flex-col gap-3">
            <h1 className="flex flex-wrap items-center gap-3 text-3xl font-bold tracking-tight">
              {d.title}
              {d.status === 'CLOSED' && (
                <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-muted-foreground">
                  Ditutup
                </span>
              )}
            </h1>
            <p className="text-sm text-muted-foreground">
              {formatDay(d.startsOn)} – {formatDay(d.endsOn)} · Transfer ke{' '}
              <b>{d.officialAccount}</b>
            </p>
            <p className="whitespace-pre-line">{d.description}</p>
            <Progress drive={d} />
            <p className="text-sm">
              Disalurkan {formatRupiah(d.disbursed)} · Saldo <b>{formatRupiah(d.balance)}</b>
            </p>
            <div className="flex flex-wrap gap-2">
              {d.status === 'OPEN' && mode !== 'donate' && (
                <Button onClick={() => setMode('donate')}>Laporkan donasi</Button>
              )}
              {lead && d.status === 'OPEN' && (
                <Button variant="outline" onClick={() => setMode('edit')}>
                  Ubah
                </Button>
              )}
              {lead && d.balance > 0 && mode !== 'disburse' && (
                <Button variant="outline" onClick={() => setMode('disburse')}>
                  Catat penyaluran
                </Button>
              )}
              {lead && d.status === 'OPEN' && (
                <Button
                  variant="outline"
                  disabled={close.isPending}
                  onClick={() => close.mutate(undefined)}
                >
                  Tutup penggalangan
                </Button>
              )}
            </div>
            {close.isError && <ErrorText>{donationErrorMessage(close.error)}</ErrorText>}
          </div>
          {d.poster &&
            (posterUrl ? (
              <img
                src={posterUrl}
                alt={`Poster ${d.title}`}
                className="w-full rounded-xl border border-border"
              />
            ) : (
              <div className="aspect-[3/4] w-full animate-pulse rounded-xl bg-muted" />
            ))}
        </div>
      )}
      {d && mode === 'donate' && (
        <DonateForm
          driveId={d.id}
          onDone={(ok) => {
            setSent(!!ok);
            done();
          }}
        />
      )}
      {sent && (
        <p className="rounded-xl bg-success/15 p-4 text-sm font-semibold text-success">
          Donasimu tercatat dan menunggu verifikasi SSD. Pantau statusnya di{' '}
          <Link to="/donasi" className="underline">
            Donasiku
          </Link>
          .
        </p>
      )}
      {d && mode === 'disburse' && (
        <DisbursementForm driveId={d.id} balance={d.balance} onDone={done} />
      )}
      {d && isSsd(state.user) && <Queue drive={d} />}
      {report.data && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="flex flex-col gap-2">
            <h2 className="text-xl font-bold">
              Donasi terverifikasi ({report.data.donations.meta.total})
            </h2>
            <ul className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card text-sm">
              {report.data.donations.data.length === 0 && (
                <li className="px-4 py-2 text-muted-foreground">Belum ada donasi terverifikasi.</li>
              )}
              {report.data.donations.data.map((x) => (
                <li key={x.id} className="flex justify-between gap-2 px-4 py-2">
                  <span>
                    {x.name}{' '}
                    <span className="text-muted-foreground">· {formatDay(x.transferredOn)}</span>
                  </span>
                  <b>{formatRupiah(x.amount)}</b>
                </li>
              ))}
            </ul>
            <Pager meta={report.data.donations.meta} onPage={setPage} />
          </div>
          <div className="flex flex-col gap-2">
            <h2 className="text-xl font-bold">Penyaluran ({report.data.disbursements.length})</h2>
            <ul className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card text-sm">
              {report.data.disbursements.length === 0 && (
                <li className="px-4 py-2 text-muted-foreground">Belum ada penyaluran.</li>
              )}
              {report.data.disbursements.map((x) => (
                <li key={x.id} className="flex flex-col gap-0.5 px-4 py-2">
                  <span className="flex justify-between gap-2">
                    <span>
                      {x.recipient}{' '}
                      <span className="text-muted-foreground">· {formatDay(x.disbursedOn)}</span>
                    </span>
                    <b>{formatRupiah(x.amount)}</b>
                  </span>
                  <span className="text-muted-foreground">{x.description}</span>
                  <button
                    type="button"
                    className="self-start font-semibold text-primary hover:underline"
                    onClick={() =>
                      void downloadEvidence(`/disbursements/${x.id}/proof`, x.proof.originalName)
                    }
                  >
                    Unduh bukti
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}

/** US-22.3: SSD's verification queue with the private transfer proofs. */
function Queue({ drive }: { drive: Drive }) {
  const [status, setStatus] = useState<DonationStatus | undefined>('PENDING');
  const [page, setPage] = useState(1);
  const queue = useQueue(drive.id, status, page, true);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold">Verifikasi donasi</h2>
        <select
          aria-label="Filter status donasi"
          className={cn(selectClass, 'w-auto')}
          value={status ?? ''}
          onChange={(e) => {
            setStatus((e.target.value || undefined) as DonationStatus | undefined);
            setPage(1);
          }}
        >
          <option value="">Semua</option>
          {(Object.keys(DONATION_STATUS_LABEL) as DonationStatus[]).map((s) => (
            <option key={s} value={s}>
              {DONATION_STATUS_LABEL[s]}
            </option>
          ))}
        </select>
      </div>
      <ul className="flex flex-col gap-2">
        {queue.data?.data.length === 0 && (
          <p className="text-sm text-muted-foreground">Tidak ada donasi.</p>
        )}
        {queue.data?.data.map((x) => (
          <QueueRow key={x.id} donation={x} />
        ))}
      </ul>
      <Pager meta={queue.data?.meta} onPage={setPage} />
    </div>
  );
}

function QueueRow({ donation: x }: { donation: Donation }) {
  const decide = useDecide();
  const [reason, setReason] = useState('');
  return (
    <li className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>
          <b>{formatRupiah(x.amount)}</b> dari {x.displayName}
          <span className="text-muted-foreground"> · transfer {formatDay(x.transferredOn)}</span>
        </span>
        <span className="flex items-center gap-3">
          <button
            type="button"
            className="font-semibold text-primary hover:underline"
            onClick={() => void downloadEvidence(`/donations/${x.id}/proof`, 'bukti-transfer')}
          >
            Lihat bukti
          </button>
          <span className="text-muted-foreground">{DONATION_STATUS_LABEL[x.status]}</span>
        </span>
      </div>
      {x.reason && <p className="text-muted-foreground">Alasan: {x.reason}</p>}
      {x.status === 'PENDING' && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            disabled={decide.isPending}
            onClick={() => decide.mutate({ id: x.id, status: 'VERIFIED' })}
          >
            Verifikasi
          </Button>
          <Input
            aria-label="Alasan penolakan"
            placeholder="Alasan penolakan (min. 10 karakter)"
            className="h-9 flex-[1_1_220px]"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <Button
            size="sm"
            variant="outline"
            disabled={decide.isPending || reason.trim().length < 10}
            onClick={() => decide.mutate({ id: x.id, status: 'REJECTED', reason: reason.trim() })}
          >
            Tolak
          </Button>
        </div>
      )}
      {decide.isError && <ErrorText>{donationErrorMessage(decide.error)}</ErrorText>}
    </li>
  );
}
