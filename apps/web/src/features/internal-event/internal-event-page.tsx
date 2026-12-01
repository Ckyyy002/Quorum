import { ArrowLeft } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { Pager } from '@/components/pager';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/auth-context';
import { ErrorText } from '@/features/org/org-forms';
import { formatDateTime } from '@/features/proker/labels';
import {
  AUDIENCE_LABEL,
  internalEventErrorMessage,
  isIa,
  publishesEvents,
  useCancelRegistration,
  useEventQrToken,
  useInternalEvent,
  usePosterUrl,
  usePublishEvent,
  useRecap,
  useRegister,
  useRegistrations,
  useToggleAttendance,
  type InternalEvent,
  type RecapLine,
} from './internal-event-api';
import { InternalEventForm } from './internal-event-form';

/** US-20: one event — register or cancel; IA edits, publishes and runs the QR attendance here. */
export function InternalEventPage() {
  const { id = '' } = useParams();
  const { state } = useAuth();
  const event = useInternalEvent(id);
  const [editing, setEditing] = useState(false);
  const e = event.data;
  const posterUrl = usePosterUrl(id, e?.poster?.id);
  if (state.status !== 'authenticated') return null;
  const ia = isIa(state.user);

  return (
    <section className="flex flex-col gap-6">
      <Link to="/acara" className="flex items-center gap-1 text-sm text-muted-foreground">
        <ArrowLeft className="size-4" aria-hidden="true" /> Acara internal
      </Link>
      {event.isError && <ErrorText>{internalEventErrorMessage(event.error)}</ErrorText>}
      {e && editing && <InternalEventForm current={e} onDone={() => setEditing(false)} />}
      {e && !editing && (
        <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_280px]">
          <div className="flex flex-col gap-3">
            <h1 className="flex flex-wrap items-center gap-3 text-3xl font-bold tracking-tight">
              {e.name}
              {e.status === 'DRAFT' && (
                <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-muted-foreground">
                  Draf
                </span>
              )}
            </h1>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className="text-muted-foreground">Waktu</dt>
              <dd>
                {formatDateTime(e.startsAt)} – {formatDateTime(e.endsAt)} WIB
              </dd>
              <dt className="text-muted-foreground">Tempat</dt>
              <dd>{e.place}</dd>
              <dt className="text-muted-foreground">Peserta</dt>
              <dd>{AUDIENCE_LABEL[e.audience]}</dd>
              <dt className="text-muted-foreground">Daftar s.d.</dt>
              <dd>{formatDateTime(e.registrationDeadline)} WIB</dd>
              <dt className="text-muted-foreground">Kuota</dt>
              <dd>
                {e.quota === null ? 'Tanpa batas' : `${e.seatsLeft} dari ${e.quota} kursi tersisa`}{' '}
                · {e.registered} terdaftar
              </dd>
            </dl>
            <p className="whitespace-pre-line">{e.description}</p>
            {e.status === 'PUBLISHED' && <MyRegistration e={e} />}
            {ia && (
              <IaActions
                e={e}
                canPublish={publishesEvents(state.user)}
                onEdit={() => setEditing(true)}
              />
            )}
          </div>
          {e.poster &&
            (posterUrl ? (
              <img
                src={posterUrl}
                alt={`Poster ${e.name}`}
                className="w-full rounded-xl border border-border"
              />
            ) : (
              <div className="aspect-[3/4] w-full animate-pulse rounded-xl bg-muted" />
            ))}
        </div>
      )}
      {e && ia && e.status === 'PUBLISHED' && <Attendance e={e} />}
    </section>
  );
}

/** US-20.2: register while open and in the audience; cancel until the deadline. The API decides (409/403). */
function MyRegistration({ e }: { e: InternalEvent }) {
  const register = useRegister(e.id);
  const cancel = useCancelRegistration(e.id);
  const [error, setError] = useState<string | null>(null);
  const closed = new Date(e.registrationDeadline) < new Date();
  const run = (action: Promise<unknown>) => {
    setError(null);
    action.catch((err: unknown) => setError(internalEventErrorMessage(err)));
  };

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4">
      <ErrorText>{error}</ErrorText>
      {e.myRegistration ? (
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-semibold text-success">
            {e.myRegistration.attendedAt ? 'Kamu sudah hadir.' : 'Kamu sudah terdaftar.'}
          </span>
          {!closed && !e.myRegistration.attendedAt && (
            <Button
              size="sm"
              variant="outline"
              disabled={cancel.isPending}
              onClick={() => run(cancel.mutateAsync(undefined))}
            >
              Batalkan pendaftaran
            </Button>
          )}
        </div>
      ) : !e.inAudience ? (
        <p className="text-sm text-muted-foreground">Acara ini khusus fungsionaris HMTC.</p>
      ) : closed ? (
        <p className="text-sm text-muted-foreground">Pendaftaran sudah ditutup.</p>
      ) : e.seatsLeft === 0 ? (
        <p className="text-sm text-muted-foreground">Kuota sudah penuh.</p>
      ) : (
        <div>
          <Button
            disabled={register.isPending}
            onClick={() => run(register.mutateAsync(undefined))}
          >
            Daftar
          </Button>
        </div>
      )}
    </div>
  );
}

function IaActions(props: { e: InternalEvent; canPublish: boolean; onEdit: () => void }) {
  const publish = usePublishEvent(props.e.id);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-2 border-t border-border pt-4">
      <ErrorText>{error}</ErrorText>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={props.onEdit}>
          Ubah
        </Button>
        {props.e.status === 'DRAFT' &&
          (props.canPublish ? (
            <Button
              size="sm"
              disabled={publish.isPending}
              onClick={() =>
                void publish
                  .mutateAsync(undefined)
                  .catch((err: unknown) => setError(internalEventErrorMessage(err)))
              }
            >
              Publikasikan
            </Button>
          ) : (
            <span className="text-sm text-muted-foreground">
              Menunggu Kadep/Sekdep IA mempublikasikan.
            </span>
          ))}
      </div>
    </div>
  );
}

/** US-20.3: QR on screen while open, the registrants, and the recap per department and batch. */
function Attendance({ e }: { e: InternalEvent }) {
  const toggle = useToggleAttendance(e.id, e.attendanceOpen);
  const qr = useEventQrToken(e.id, e.attendanceOpen);
  const recap = useRecap(e.id, true);
  const [page, setPage] = useState(1);
  const registrations = useRegistrations(e.id, page, true);
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold">Presensi</h2>
        <Button
          size="sm"
          variant={e.attendanceOpen ? 'outline' : 'default'}
          disabled={toggle.isPending}
          onClick={() => {
            setError(null);
            toggle
              .mutateAsync(undefined)
              .catch((err: unknown) => setError(internalEventErrorMessage(err)));
          }}
        >
          {e.attendanceOpen ? 'Tutup presensi' : 'Buka presensi QR'}
        </Button>
      </div>
      <ErrorText>{error}</ErrorText>
      {e.attendanceOpen && qr.data && (
        <div className="flex flex-col items-center gap-2 self-start rounded-xl border border-border bg-white p-5">
          <QRCodeSVG
            value={`${window.location.origin}/acara/${e.id}/hadir?t=${encodeURIComponent(qr.data.token)}`}
            size={240}
            marginSize={2}
            title="QR presensi"
          />
          <span className="text-xs text-muted-foreground">
            Pindai dengan kamera HP · QR berganti otomatis tiap 30 detik
          </span>
        </div>
      )}
      {recap.data && (
        <div className="grid gap-4 md:grid-cols-2">
          <RecapTable title="Per departemen" lines={recap.data.byDepartment} />
          <RecapTable title="Per angkatan" lines={recap.data.byBatch} />
        </div>
      )}
      <div className="flex flex-col gap-2">
        <h3 className="font-bold">
          Pendaftar ({recap.data?.total.attended ?? 0} hadir dari{' '}
          {recap.data?.total.registered ?? 0})
        </h3>
        <ul className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card text-sm">
          {registrations.data?.data.map((r) => (
            <li key={r.id} className="flex justify-between gap-2 px-4 py-2">
              <span>
                {r.user.name}
                {r.user.nrp && <span className="text-muted-foreground"> · {r.user.nrp}</span>}
              </span>
              <span
                className={r.attendedAt ? 'font-semibold text-success' : 'text-muted-foreground'}
              >
                {r.attendedAt ? `Hadir ${formatDateTime(r.attendedAt)}` : 'Belum hadir'}
              </span>
            </li>
          ))}
        </ul>
        <Pager meta={registrations.data?.meta} onPage={setPage} />
      </div>
    </div>
  );
}

function RecapTable({ title, lines }: { title: string; lines: RecapLine[] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full text-sm">
        <caption className="px-4 pt-3 text-left font-semibold">{title}</caption>
        <thead className="text-left text-muted-foreground">
          <tr>
            <th className="px-4 py-2 font-medium">Kelompok</th>
            <th className="px-4 py-2 text-right font-medium">Daftar</th>
            <th className="px-4 py-2 text-right font-medium">Hadir</th>
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {lines.length === 0 && (
            <tr>
              <td colSpan={3} className="px-4 py-2 text-muted-foreground">
                Belum ada pendaftar.
              </td>
            </tr>
          )}
          {lines.map((l) => (
            <tr key={l.label} className="border-t border-border">
              <td className="px-4 py-2">{l.label}</td>
              <td className="px-4 py-2 text-right">{l.registered}</td>
              <td className="px-4 py-2 text-right">{l.attended}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
