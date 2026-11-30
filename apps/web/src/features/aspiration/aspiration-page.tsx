import { ArrowLeft, Paperclip } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/auth-context';
import { FormField } from '@/features/auth/form-field';
import { downloadEvidence } from '@/features/evidence/evidence';
import { ErrorText, selectClass } from '@/features/org/org-forms';
import { formatDateTime } from '@/features/proker/labels';
import {
  aspirationErrorMessage,
  CATEGORY_LABEL,
  isSw,
  NEXT_STATUSES,
  STATUS_LABEL,
  useAspiration,
  useHideAspiration,
  useRespondAspiration,
  type Aspiration,
  type AspirationStatus,
} from './aspiration-api';
import { StatusBadge } from './aspirations-page';

/** US-16.2, 16.3: one aspiration with SW's responses; SW also answers or hides it here. */
export function AspirationPage() {
  const { id = '' } = useParams();
  const { state } = useAuth();
  const aspiration = useAspiration(id);
  if (state.status !== 'authenticated') return null;
  const a = aspiration.data;

  return (
    <section className="flex flex-col gap-5">
      <Link to="/aspirasi" className="flex items-center gap-1 text-sm text-muted-foreground">
        <ArrowLeft className="size-4" aria-hidden="true" /> Semua aspirasi
      </Link>
      {aspiration.isError && <ErrorText>{aspirationErrorMessage(aspiration.error)}</ErrorText>}
      {a && (
        <>
          <div className="flex flex-col gap-2">
            <h1 className="flex flex-wrap items-center gap-3 text-3xl font-bold tracking-tight">
              {a.title} <StatusBadge status={a.status} />
            </h1>
            <p className="text-sm text-muted-foreground">
              {CATEGORY_LABEL[a.category]} · dikirim {formatDateTime(a.createdAt)}
              {a.author !== undefined && ` · ${a.author?.name ?? 'Anonim'}`}
            </p>
            {a.hiddenAt && (
              <p className="rounded-lg bg-muted px-3 py-2 text-sm">
                Disembunyikan dari Mahasiswa TC: {a.hiddenReason}
              </p>
            )}
            <p className="whitespace-pre-line">{a.body}</p>
            {a.file && <Attachment a={a} />}
          </div>

          <div className="flex flex-col gap-3">
            <h2 className="text-xl font-bold">Tanggapan Departemen SW</h2>
            {a.responses.length === 0 && (
              <p className="text-sm text-muted-foreground">Belum ada tanggapan.</p>
            )}
            <ol className="flex flex-col gap-3 border-l-2 border-border pl-4">
              {a.responses.map((r) => (
                <li key={r.id} className="flex flex-col gap-1">
                  <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                    <StatusBadge status={r.status} /> {formatDateTime(r.createdAt)}
                    {r.responder && ` · ${r.responder.name}`}
                  </p>
                  <p className="whitespace-pre-line">{r.body}</p>
                </li>
              ))}
            </ol>
          </div>

          {isSw(state.user) && <SwPanel a={a} />}
        </>
      )}
    </section>
  );
}

function Attachment({ a }: { a: Aspiration }) {
  const [failed, setFailed] = useState(false);
  if (!a.file) return null;
  const { originalName } = a.file;
  return (
    <div>
      <Button
        variant="outline"
        size="sm"
        onClick={() =>
          void downloadEvidence(`/aspirations/${a.id}/file`, originalName).catch(() =>
            setFailed(true),
          )
        }
      >
        <Paperclip className="size-4" aria-hidden="true" /> {originalName}
      </Button>
      {failed && <ErrorText>Lampiran tidak bisa diunduh.</ErrorText>}
    </div>
  );
}

/** Respond (status + required text) or hide with a reason. The API checks every rule again. */
function SwPanel({ a }: { a: Aspiration }) {
  const next = NEXT_STATUSES[a.status];
  const respond = useRespondAspiration(a.id);
  const hide = useHideAspiration(a.id);
  const [status, setStatus] = useState<AspirationStatus | ''>(next[0] ?? '');
  const [body, setBody] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<unknown>, reset: () => void) => {
    setError(null);
    try {
      await action();
      reset();
    } catch (e) {
      setError(aspirationErrorMessage(e));
    }
  };

  return (
    <div className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5">
      <h2 className="text-lg font-bold">Tindak lanjut SW</h2>
      <ErrorText>{error}</ErrorText>
      {next.length > 0 ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!status) return;
            void run(
              () => respond.mutateAsync({ status, body: body.trim() }),
              () => setBody(''),
            );
          }}
        >
          <FormField id="sw-status" label="Status baru">
            <select
              id="sw-status"
              className={selectClass}
              value={status}
              onChange={(e) => setStatus(e.target.value as AspirationStatus)}
            >
              {next.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </FormField>
          <FormField
            id="sw-body"
            label={status === 'REJECTED' ? 'Alasan penolakan' : 'Tanggapan'}
            hint="Wajib, minimal 10 karakter. Tampil untuk semua Mahasiswa TC."
          >
            <textarea
              id="sw-body"
              rows={3}
              className={selectClass + ' h-auto py-2'}
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
          </FormField>
          <div>
            <Button type="submit" disabled={respond.isPending || body.trim().length < 10}>
              Kirim tanggapan
            </Button>
          </div>
        </form>
      ) : (
        <p className="text-sm text-muted-foreground">Status sudah final.</p>
      )}
      {!a.hiddenAt && (
        <form
          className="flex flex-col gap-2 border-t border-border pt-4"
          onSubmit={(e) => {
            e.preventDefault();
            void run(
              () => hide.mutateAsync(reason.trim()),
              () => setReason(''),
            );
          }}
        >
          <FormField
            id="sw-hide"
            label="Sembunyikan (konten tidak pantas)"
            hint="Aspirasi hilang untuk semua orang di luar SW, termasuk pengirimnya."
          >
            <textarea
              id="sw-hide"
              rows={2}
              className={selectClass + ' h-auto py-2'}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </FormField>
          <div>
            <Button
              type="submit"
              variant="destructive"
              disabled={hide.isPending || reason.trim().length < 10}
            >
              Sembunyikan
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
