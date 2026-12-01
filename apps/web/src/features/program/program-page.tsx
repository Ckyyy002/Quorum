import { ArrowLeft } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Pager } from '@/components/pager';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/auth-context';
import { ErrorText } from '@/features/org/org-forms';
import { formatDateTime } from '@/features/proker/labels';
import { cn } from '@/lib/utils';
import {
  batchesLabel,
  isSrd,
  PASS_LABEL,
  PROGRAM_STATUS_LABEL,
  programErrorMessage,
  publishesPrograms,
  REGISTRATION_LABEL,
  useCancel,
  useDecide,
  useDeleteProgram,
  useMine,
  useProgram,
  useProgramAction,
  useRegister,
  useRegistrations,
  useSessionQrToken,
  useToggleSessionAttendance,
  type Pass,
  type Program,
  type Session,
} from './program-api';
import { ProgramForm, SessionForm } from './program-form';

/** Runs a mutation and keeps its Indonesian error message for the caller to show. */
function useRun() {
  const [error, setError] = useState<string | null>(null);
  const run = (action: Promise<unknown>) => {
    setError(null);
    action.catch((err: unknown) => setError(programErrorMessage(err)));
  };
  return { error, run };
}

/** US-15: one program — register and follow my progress; SRD manages sessions, selection and attendance here. */
export function ProgramPage() {
  const { id = '' } = useParams();
  const { state } = useAuth();
  const program = useProgram(id);
  const [editing, setEditing] = useState(false);
  const p = program.data;
  if (state.status !== 'authenticated') return null;
  const srd = isSrd(state.user);

  return (
    <section className="flex flex-col gap-6">
      <Link to="/program" className="flex items-center gap-1 text-sm text-muted-foreground">
        <ArrowLeft className="size-4" aria-hidden="true" /> Program pengembangan
      </Link>
      {program.isError && <ErrorText>{programErrorMessage(program.error)}</ErrorText>}
      {p && editing && <ProgramForm current={p} onDone={() => setEditing(false)} />}
      {p && !editing && (
        <>
          <div className="flex flex-col gap-3">
            <h1 className="flex flex-wrap items-center gap-3 text-3xl font-bold tracking-tight">
              {p.name}
              <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-muted-foreground">
                {PROGRAM_STATUS_LABEL[p.status]}
              </span>
            </h1>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className="text-muted-foreground">Peserta</dt>
              <dd>
                {batchesLabel(p.targetBatches)}
                {p.selective && ' · diseleksi SRD'}
              </dd>
              <dt className="text-muted-foreground">Pendaftaran</dt>
              <dd>
                {formatDateTime(p.registrationOpensAt)} – {formatDateTime(p.registrationClosesAt)}{' '}
                WIB
              </dd>
              <dt className="text-muted-foreground">Kuota</dt>
              <dd>{p.quota === null ? 'Tanpa batas' : `${p.taken ?? 0} dari ${p.quota} terisi`}</dd>
              <dt className="text-muted-foreground">Lulus</dt>
              <dd>Hadir minimal {p.passThreshold} % dari semua sesi</dd>
            </dl>
            <p className="whitespace-pre-line">{p.description}</p>
            {p.status !== 'DRAFT' && <MyRegistration p={p} />}
            {srd && (
              <SrdActions
                p={p}
                canPublish={publishesPrograms(state.user)}
                onEdit={() => setEditing(true)}
              />
            )}
          </div>
          <Sessions p={p} srd={srd} />
          {srd && p.status !== 'DRAFT' && <Participants p={p} />}
        </>
      )}
    </section>
  );
}

function PassBadge({ pass }: { pass: Pass }) {
  return (
    <span
      className={cn(
        'rounded-full px-2.5 py-0.5 text-xs font-semibold',
        pass.status === 'PASSED'
          ? 'bg-success/15 text-success'
          : pass.status === 'NOT_PASSED'
            ? 'bg-destructive/10 text-destructive'
            : 'bg-muted text-muted-foreground',
      )}
    >
      {PASS_LABEL[pass.status]} · {pass.attended}/{pass.total} sesi ({pass.percent} %)
    </span>
  );
}

/** US-15.2, 15.4: register, cancel while the window is open, and my attendance and pass status. */
function MyRegistration({ p }: { p: Program }) {
  const register = useRegister(p.id);
  const cancel = useCancel(p.id);
  const mine = useMine(p.id, !!p.myRegistration);
  const { error, run } = useRun();
  const now = new Date();
  const open =
    p.status === 'PUBLISHED' &&
    new Date(p.registrationOpensAt) <= now &&
    now <= new Date(p.registrationClosesAt);
  const full = p.quota !== null && (p.taken ?? 0) >= p.quota;

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
      <ErrorText>{error}</ErrorText>
      {p.myRegistration ? (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-semibold">
              Status pendaftaran: {REGISTRATION_LABEL[p.myRegistration.status]}
            </span>
            {mine.data && p.myRegistration.status === 'ACCEPTED' && (
              <PassBadge pass={mine.data.pass} />
            )}
            {open && (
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
          {mine.data && mine.data.sessions.length > 0 && (
            <ul className="flex flex-col gap-1 text-sm">
              {mine.data.sessions.map((s) => (
                <li key={s.id} className="flex justify-between gap-2">
                  <span>
                    {s.title} · {formatDateTime(s.startsAt)}
                  </span>
                  <span
                    className={s.attended ? 'font-semibold text-success' : 'text-muted-foreground'}
                  >
                    {s.attended ? 'Hadir' : 'Belum hadir'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : !p.inTargetBatch ? (
        <p className="text-sm text-muted-foreground">
          Program ini untuk {batchesLabel(p.targetBatches).toLowerCase()} (angkatan dari verifikasi
          Mahasiswa TC).
        </p>
      ) : !open ? (
        <p className="text-sm text-muted-foreground">Pendaftaran sedang tidak dibuka.</p>
      ) : full ? (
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

function SrdActions(props: { p: Program; canPublish: boolean; onEdit: () => void }) {
  const action = useProgramAction(props.p.id);
  const remove = useDeleteProgram(props.p.id);
  const navigate = useNavigate();
  const { error, run } = useRun();
  const { p, canPublish } = props;
  return (
    <div className="flex flex-col gap-2 border-t border-border pt-4">
      <ErrorText>{error}</ErrorText>
      <div className="flex flex-wrap items-center gap-2">
        {p.status !== 'CLOSED' && (
          <Button size="sm" variant="outline" onClick={props.onEdit}>
            Ubah
          </Button>
        )}
        {canPublish && p.status === 'DRAFT' && (
          <Button
            size="sm"
            disabled={action.isPending}
            onClick={() => run(action.mutateAsync('publish'))}
          >
            Publikasikan
          </Button>
        )}
        {canPublish && p.status === 'PUBLISHED' && (
          <Button
            size="sm"
            variant="outline"
            disabled={action.isPending}
            onClick={() => run(action.mutateAsync('close'))}
          >
            Tutup program
          </Button>
        )}
        {!canPublish && p.status === 'DRAFT' && (
          <span className="text-sm text-muted-foreground">
            Menunggu Kadep/Sekdep SRD mempublikasikan.
          </span>
        )}
        {(p.taken ?? 0) === 0 && p.status !== 'CLOSED' && (
          <Button
            size="sm"
            variant="outline"
            disabled={remove.isPending}
            onClick={() => run(remove.mutateAsync(undefined).then(() => navigate('/program')))}
          >
            Hapus
          </Button>
        )}
      </div>
    </div>
  );
}

/** US-15.1, 15.3: the schedule; SRD adds sessions and runs the QR per session. */
function Sessions({ p, srd }: { p: Program; srd: boolean }) {
  const [adding, setAdding] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-bold">Sesi ({p.sessions.length})</h2>
        {srd && p.status !== 'CLOSED' && !adding && (
          <Button variant="outline" onClick={() => setAdding(true)}>
            Tambah sesi
          </Button>
        )}
      </div>
      {adding && <SessionForm programId={p.id} onDone={() => setAdding(false)} />}
      {p.sessions.length === 0 && <p className="text-sm text-muted-foreground">Belum ada sesi.</p>}
      <ul className="flex flex-col gap-2">
        {p.sessions.map((s) => (
          <SessionRow key={s.id} s={s} manage={srd && p.status === 'PUBLISHED'} />
        ))}
      </ul>
    </div>
  );
}

function SessionRow({ s, manage }: { s: Session; manage: boolean }) {
  const toggle = useToggleSessionAttendance(s.id, s.attendanceOpen);
  const qr = useSessionQrToken(s.id, manage && s.attendanceOpen);
  const { error, run } = useRun();
  return (
    <li className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-semibold">{s.title}</p>
          <p className="text-sm text-muted-foreground">
            {formatDateTime(s.startsAt)} – {formatDateTime(s.endsAt)} WIB · {s.place}
            {manage && ` · ${s._count.attendances} hadir`}
          </p>
        </div>
        {manage && (
          <Button
            size="sm"
            variant={s.attendanceOpen ? 'outline' : 'default'}
            disabled={toggle.isPending}
            onClick={() => run(toggle.mutateAsync(undefined))}
          >
            {s.attendanceOpen ? 'Tutup presensi' : 'Buka presensi QR'}
          </Button>
        )}
      </div>
      <ErrorText>{error}</ErrorText>
      {manage && s.attendanceOpen && qr.data && (
        <div className="flex flex-col items-center gap-2 self-start rounded-xl border border-border bg-white p-5">
          <QRCodeSVG
            value={`${window.location.origin}/program/sesi/${s.id}/hadir?t=${encodeURIComponent(qr.data.token)}`}
            size={220}
            marginSize={2}
            title={`QR presensi ${s.title}`}
          />
          <span className="text-xs text-muted-foreground">QR berganti otomatis tiap 30 detik</span>
        </div>
      )}
    </li>
  );
}

/** US-15.3: registrants with their attendance and pass status; decisions for a selective program. */
function Participants({ p }: { p: Program }) {
  const [page, setPage] = useState(1);
  const list = useRegistrations(p.id, page, true);
  const decide = useDecide();
  const { error, run } = useRun();
  return (
    <div className="flex flex-col gap-2">
      <h2 className="text-xl font-bold">Peserta ({list.data?.meta.total ?? 0})</h2>
      <ErrorText>{error}</ErrorText>
      <ul className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card text-sm">
        {list.data?.data.length === 0 && <Empty>Belum ada pendaftar.</Empty>}
        {list.data?.data.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
            <span>
              {r.user.name}
              {r.user.nrp && <span className="text-muted-foreground"> · {r.user.nrp}</span>}
            </span>
            <span className="flex flex-wrap items-center gap-2">
              {r.status === 'ACCEPTED' ? (
                <PassBadge pass={r.pass} />
              ) : (
                <span className="text-muted-foreground">{REGISTRATION_LABEL[r.status]}</span>
              )}
              {p.selective && r.status === 'PENDING' && (
                <>
                  <Button
                    size="sm"
                    disabled={decide.isPending}
                    onClick={() => run(decide.mutateAsync({ id: r.id, status: 'ACCEPTED' }))}
                  >
                    Terima
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={decide.isPending}
                    onClick={() => run(decide.mutateAsync({ id: r.id, status: 'REJECTED' }))}
                  >
                    Tolak
                  </Button>
                </>
              )}
            </span>
          </li>
        ))}
      </ul>
      <Pager meta={list.data?.meta} onPage={setPage} />
    </div>
  );
}

const Empty = ({ children }: { children: ReactNode }) => (
  <li className="px-4 py-2 text-muted-foreground">{children}</li>
);
