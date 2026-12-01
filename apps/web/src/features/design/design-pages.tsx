import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useParams } from 'react-router';
import { z } from 'zod';
import { Pager } from '@/components/pager';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/features/auth/auth-context';
import { FormField } from '@/features/auth/form-field';
import { downloadEvidence } from '@/features/evidence/evidence';
import { ErrorText, selectClass } from '@/features/org/org-forms';
import { formatDateTime, formatDay } from '@/features/proker/labels';
import { cn } from '@/lib/utils';
import {
  designErrorMessage,
  isCreativeDesign,
  KIND_LABEL,
  MAX_DESIGN_BYTES,
  MOVE_LABEL,
  RESULT_STATUSES,
  STATUS_LABEL,
  useAskDesign,
  useDesigners,
  useDesignRequest,
  useMoveDesign,
  useMyRequests,
  useQueue,
  useUploadResult,
  type DesignKind,
  type DesignRequest,
  type DesignStatus,
} from './design-api';
import { PublicationSection } from './publication-pages';

export function DesignStatusBadge({ status }: { status: DesignStatus }) {
  return (
    <span
      className={cn(
        'rounded-full px-2.5 py-0.5 text-xs font-semibold',
        status === 'DONE'
          ? 'bg-success/15 text-success'
          : status === 'REJECTED'
            ? 'bg-destructive/10 text-destructive'
            : status === 'AWAITING_APPROVAL'
              ? 'bg-primary/15 text-primary'
              : 'bg-muted text-muted-foreground',
      )}
    >
      {STATUS_LABEL[status]}
    </span>
  );
}

/** One row in any list of requests, linking to its page. */
export function RequestRow({ r }: { r: DesignRequest }) {
  return (
    <li>
      <Link
        to={`/desain/${r.id}`}
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card p-4 text-sm hover:bg-accent"
      >
        <span>
          <b>{KIND_LABEL[r.kind]}</b> untuk {r.proker.name}
          <span className="text-muted-foreground">
            {' '}
            · tenggat {formatDay(r.deadline)}
            {r.designer && ` · desainer ${r.designer.user.name}`}
          </span>
        </span>
        <span className="flex items-center gap-2">
          {r.nextMoves.length > 0 && (
            <span className="text-xs font-semibold text-primary">Perlu tindakanmu</span>
          )}
          <DesignStatusBadge status={r.status} />
        </span>
      </Link>
    </li>
  );
}

/** US-23.1, 23.2: Creative Design's queue and "my requests". */
export function DesignRequestsPage() {
  const { state } = useAuth();
  const cmi = state.status === 'authenticated' && isCreativeDesign(state.user);
  const [tab, setTab] = useState<'queue' | 'mine'>(cmi ? 'queue' : 'mine');
  const [status, setStatus] = useState<DesignStatus | undefined>();
  const [page, setPage] = useState(1);
  const queue = useQueue({ status, page }, tab === 'queue' && cmi);
  const mine = useMyRequests({ status, page });
  const list = tab === 'queue' ? queue : mine;

  return (
    <section className="flex flex-col gap-5">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Permintaan desain</h1>
        <p className="text-muted-foreground">
          Desain dari Biro Creative Design CMI. Ajukan dari halaman proker; tenggat minimal 3 hari.
        </p>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-2 border-b border-border">
        <div role="tablist" className="flex gap-1">
          {(cmi ? (['queue', 'mine'] as const) : (['mine'] as const)).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => {
                setTab(t);
                setPage(1);
              }}
              className={cn(
                '-mb-px border-b-2 px-3 py-2 text-sm font-semibold',
                tab === t
                  ? 'border-navy text-foreground'
                  : 'border-transparent text-muted-foreground',
              )}
            >
              {t === 'queue' ? 'Antrian Creative Design' : 'Permintaanku'}
            </button>
          ))}
        </div>
        <select
          aria-label="Filter status"
          className={cn(selectClass, 'mb-1 w-auto')}
          value={status ?? ''}
          onChange={(e) => {
            setStatus((e.target.value || undefined) as DesignStatus | undefined);
            setPage(1);
          }}
        >
          <option value="">Status: Semua</option>
          {(Object.keys(STATUS_LABEL) as DesignStatus[]).map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
      </div>
      {list.isError && <ErrorText>{designErrorMessage(list.error)}</ErrorText>}
      {list.data?.data.length === 0 && (
        <p className="text-sm text-muted-foreground">Belum ada permintaan.</p>
      )}
      <ul className="flex flex-col gap-2">
        {list.data?.data.map((r) => (
          <RequestRow key={r.id} r={r} />
        ))}
      </ul>
      <Pager meta={list.data?.meta} onPage={setPage} />
    </section>
  );
}

/** US-23.2, 23.3: one request with the moves this viewer may make. */
export function DesignRequestPage() {
  const { id = '' } = useParams();
  const { state } = useAuth();
  const request = useDesignRequest(id);
  const r = request.data;
  const cmi = state.status === 'authenticated' && isCreativeDesign(state.user);

  return (
    <section className="flex flex-col gap-5">
      <Link to="/desain" className="flex items-center gap-1 text-sm text-muted-foreground">
        <ArrowLeft className="size-4" aria-hidden="true" /> Permintaan desain
      </Link>
      {request.isError && <ErrorText>{designErrorMessage(request.error)}</ErrorText>}
      {r && (
        <>
          <h1 className="flex flex-wrap items-center gap-3 text-3xl font-bold tracking-tight">
            {KIND_LABEL[r.kind]} untuk {r.proker.name}
            <DesignStatusBadge status={r.status} />
          </h1>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-muted-foreground">Peminta</dt>
            <dd>
              {r.requester.name} · {r.proker.department.name}
            </dd>
            <dt className="text-muted-foreground">Ukuran/format</dt>
            <dd>{r.size}</dd>
            <dt className="text-muted-foreground">Tenggat</dt>
            <dd>{formatDay(r.deadline)}</dd>
            <dt className="text-muted-foreground">Desainer</dt>
            <dd>{r.designer?.user.name ?? 'Belum ditentukan'}</dd>
            <dt className="text-muted-foreground">Revisi</dt>
            <dd>{r.revisions} dari 2</dd>
          </dl>
          <p className="whitespace-pre-line">{r.brief}</p>
          {r.note && (
            <p className="rounded-xl bg-muted p-3 text-sm">
              {r.status === 'REJECTED' ? 'Alasan penolakan' : 'Catatan revisi'}: {r.note}
            </p>
          )}
          <div className="flex flex-wrap gap-3 text-sm">
            {r.briefFile && (
              <FileButton
                label="Unduh lampiran brief"
                path={`/design-requests/${r.id}/brief`}
                name={r.briefFile.originalName}
              />
            )}
            {r.resultFile && (
              <FileButton
                label="Unduh hasil desain"
                path={`/design-requests/${r.id}/result`}
                name={r.resultFile.originalName}
              />
            )}
            {r.resultLink && (
              <a
                href={r.resultLink}
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-primary hover:underline"
              >
                Buka link hasil
              </a>
            )}
          </div>
          {cmi && RESULT_STATUSES.includes(r.status) && <ResultForm id={r.id} />}
          {r.nextMoves.length > 0 && <Moves r={r} cmi={cmi} />}
          {state.status === 'authenticated' && <PublicationSection r={r} me={state.user} />}
          <p className="text-xs text-muted-foreground">Diajukan {formatDateTime(r.createdAt)}</p>
        </>
      )}
    </section>
  );
}

function FileButton({ label, path, name }: { label: string; path: string; name: string }) {
  return (
    <button
      type="button"
      className="font-semibold text-primary hover:underline"
      onClick={() => void downloadEvidence(path, name)}
    >
      {label}
    </button>
  );
}

/** The buttons for the moves the API says this viewer may make; notes and the designer where a move needs them. */
function Moves({ r, cmi }: { r: DesignRequest; cmi: boolean }) {
  const move = useMoveDesign(r.id);
  const designers = useDesigners(cmi && r.nextMoves.includes('ACCEPTED'));
  const [note, setNote] = useState('');
  const [designer, setDesigner] = useState('');
  const needsNote = r.nextMoves.some((s) => s === 'REJECTED' || s === 'REVISION');

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4">
      {r.nextMoves.includes('ACCEPTED') && (
        <select
          aria-label="Desainer"
          className={cn(selectClass, 'w-auto')}
          value={designer}
          onChange={(e) => setDesigner(e.target.value)}
        >
          <option value="">Pilih desainer…</option>
          {designers.data?.map((d) => (
            <option key={d.id} value={d.id}>
              {d.user.name}
            </option>
          ))}
        </select>
      )}
      {needsNote && (
        <Input
          aria-label="Catatan"
          placeholder={
            r.status === 'AWAITING_APPROVAL'
              ? 'Yang perlu direvisi (min. 10 karakter)'
              : 'Alasan penolakan (min. 10 karakter)'
          }
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      )}
      <div className="flex flex-wrap gap-2">
        {r.nextMoves.map((s) => {
          const noted = s === 'REJECTED' || s === 'REVISION';
          return (
            <Button
              key={s}
              size="sm"
              variant={noted ? 'outline' : 'default'}
              disabled={
                move.isPending ||
                (noted && note.trim().length < 10) ||
                (s === 'ACCEPTED' && !designer)
              }
              onClick={() =>
                move.mutate({
                  status: s,
                  ...(noted && { note: note.trim() }),
                  ...(s === 'ACCEPTED' && { designerMembershipId: designer }),
                })
              }
            >
              {MOVE_LABEL[s]}
            </Button>
          );
        })}
      </div>
      {move.isError && <ErrorText>{designErrorMessage(move.error)}</ErrorText>}
    </div>
  );
}

/** US-23.2: upload the design (file and/or link) while working on it. */
function ResultForm({ id }: { id: string }) {
  const upload = useUploadResult(id);
  const [file, setFile] = useState<File | null>(null);
  const [link, setLink] = useState('');
  const tooBig = !!file && file.size > MAX_DESIGN_BYTES;
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4">
      <h2 className="font-bold">Unggah hasil desain</h2>
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="file"
          aria-label="File hasil desain"
          className="text-sm"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
        <Input
          aria-label="Link hasil (video/Drive)"
          placeholder="atau link (https://…)"
          className="h-9 flex-[1_1_220px]"
          value={link}
          onChange={(e) => setLink(e.target.value)}
        />
        <Button
          size="sm"
          disabled={upload.isPending || tooBig || (!file && !link.trim())}
          onClick={() =>
            upload.mutate({ file: file ?? undefined, resultLink: link.trim() || undefined })
          }
        >
          Unggah
        </Button>
      </div>
      {tooBig && <ErrorText>File lebih dari 10 MB.</ErrorText>}
      {upload.isError && <ErrorText>{designErrorMessage(upload.error)}</ErrorText>}
      {upload.isSuccess && <p className="text-sm text-success">Hasil tersimpan.</p>}
    </div>
  );
}

const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Jakarta' });
const inDays = (n: number) =>
  new Date(Date.now() + n * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Asia/Jakarta' });

// Same rules as CreateDesignRequestDto + deadlineProblem (H+3).
const schema = z.object({
  kind: z.enum(Object.keys(KIND_LABEL) as [DesignKind, ...DesignKind[]]),
  brief: z.string().trim().min(10, 'Brief minimal 10 karakter').max(3000),
  size: z.string().trim().min(2, 'Ukuran/format wajib diisi').max(100),
  deadline: z.string().refine((d) => d >= inDays(3), 'Tenggat minimal 3 hari dari hari ini'),
});

/** US-23.1: ask CMI for a design from the proker page. */
export function DesignRequestForm({ prokerId, onDone }: { prokerId: string; onDone: () => void }) {
  const ask = useAskDesign(prokerId);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { kind: 'FEED' as DesignKind, brief: '', size: '', deadline: inDays(3) },
  });
  const errors = formState.errors;
  return (
    <form
      noValidate
      className="grid gap-3 rounded-xl border border-border bg-card p-5 sm:grid-cols-2"
      onSubmit={(e) =>
        void handleSubmit(async (v) => {
          if (file && file.size > MAX_DESIGN_BYTES) return setError('Lampiran lebih dari 10 MB.');
          setError(null);
          try {
            await ask.mutateAsync({ ...v, file: file ?? undefined });
            onDone();
          } catch (err) {
            setError(designErrorMessage(err));
          }
        })(e)
      }
    >
      <h2 className="text-lg font-bold sm:col-span-2">Minta desain ke CMI</h2>
      <div className="sm:col-span-2">
        <ErrorText>{error}</ErrorText>
      </div>
      <FormField id="design-kind" label="Jenis">
        <select id="design-kind" className={selectClass} {...register('kind')}>
          {(Object.keys(KIND_LABEL) as DesignKind[]).map((k) => (
            <option key={k} value={k}>
              {KIND_LABEL[k]}
            </option>
          ))}
        </select>
      </FormField>
      <FormField id="design-size" label="Ukuran/format" error={errors.size?.message}>
        <Input id="design-size" placeholder="1080×1350 PNG" {...register('size')} />
      </FormField>
      <FormField id="design-deadline" label="Tenggat" error={errors.deadline?.message}>
        <Input id="design-deadline" type="date" min={today()} {...register('deadline')} />
      </FormField>
      <FormField id="design-file" label="Lampiran brief (opsional, maks. 10 MB)">
        <input
          id="design-file"
          type="file"
          className="text-sm"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
      </FormField>
      <div className="sm:col-span-2">
        <FormField id="design-brief" label="Brief" error={errors.brief?.message}>
          <textarea
            id="design-brief"
            rows={3}
            className="w-full rounded-lg border border-input bg-card px-3 py-2 text-sm"
            {...register('brief')}
          />
        </FormField>
      </div>
      <div className="flex gap-2 sm:col-span-2">
        <Button type="submit" disabled={formState.isSubmitting}>
          Ajukan
        </Button>
        <Button type="button" variant="outline" onClick={onDone}>
          Batal
        </Button>
      </div>
    </form>
  );
}
