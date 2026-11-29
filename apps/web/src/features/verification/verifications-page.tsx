import { Search } from 'lucide-react';
import { useState } from 'react';
import { Pager } from '@/components/pager';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ErrorText, selectClass } from '@/features/org/org-forms';
import { formatDay } from '@/features/proker/labels';
import { cn } from '@/lib/utils';
import {
  STATUS_LABEL,
  useDecideVerification,
  useVerifications,
  verificationErrorMessage,
  type Verification,
  type VerificationQuery,
  type VerificationStatus,
} from './verification-api';

const STATUS_CLASS: Record<VerificationStatus, string> = {
  PENDING: 'bg-chart-1/15 text-chart-1',
  APPROVED: 'bg-success/15 text-success',
  REJECTED: 'bg-destructive/10 text-destructive',
  REVOKED: 'bg-muted text-muted-foreground',
};

/** US-14.2: the Admin verifies Mahasiswa TC requests. Pending ones come first by default. */
export function VerificationsPage() {
  const [query, setQuery] = useState<VerificationQuery>({ status: 'PENDING', page: 1 });
  const [search, setSearch] = useState('');
  const list = useVerifications(query);
  const filter = (patch: Partial<VerificationQuery>) =>
    setQuery((q) => ({ ...q, ...patch, page: 1 }));

  return (
    <section className="flex flex-col gap-5">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Verifikasi Mahasiswa TC</h1>
        <p className="text-muted-foreground">
          Periksa NRP dan angkatan pemohon. Penolakan dan pencabutan wajib disertai alasan; pemohon
          menerima email.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <form
          role="search"
          className="flex h-9 flex-[1_1_240px] items-center gap-2 rounded-lg border border-input bg-card px-3 text-muted-foreground"
          onSubmit={(e) => {
            e.preventDefault();
            filter({ q: search.trim() || undefined });
          }}
        >
          <Search className="size-4" aria-hidden="true" />
          <input
            type="search"
            aria-label="Cari pemohon"
            placeholder="Cari nama atau NRP…"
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
            filter({ status: (e.target.value || undefined) as VerificationStatus | undefined })
          }
        >
          <option value="">Status: Semua</option>
          {(Object.keys(STATUS_LABEL) as VerificationStatus[]).map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        <Input
          aria-label="Filter angkatan"
          inputMode="numeric"
          placeholder="Angkatan"
          className="h-9 w-28"
          onChange={(e) => {
            const year = Number(e.target.value);
            // Only a full 4-digit year filters; half-typed input keeps the current list.
            if (e.target.value === '' || e.target.value.length === 4)
              filter({ batchYear: year || undefined });
          }}
        />
      </div>

      {list.isError && <ErrorText>{verificationErrorMessage(list.error)}</ErrorText>}
      {list.data?.data.length === 0 && (
        <p className="text-sm text-muted-foreground">Tidak ada pengajuan yang cocok.</p>
      )}
      {!!list.data?.data.length && (
        <ul className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card">
          {list.data.data.map((v) => (
            <VerificationRow key={v.id} v={v} />
          ))}
        </ul>
      )}
      <Pager meta={list.data?.meta} onPage={(page) => setQuery((q) => ({ ...q, page }))} />
    </section>
  );
}

function VerificationRow({ v }: { v: Verification }) {
  const decide = useDecideVerification();
  // Reject and revoke ask for a reason inline; approve is one click.
  const [asking, setAsking] = useState<'reject' | 'revoke' | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  const run = async (action: 'approve' | 'reject' | 'revoke', why?: string) => {
    setError(null);
    try {
      await decide.mutateAsync({ id: v.id, action, reason: why });
      setAsking(null);
      setReason('');
    } catch (e) {
      setError(verificationErrorMessage(e));
    }
  };

  return (
    <li className="flex flex-col gap-2 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold">
            {v.user.name}
            <span
              className={cn(
                'ml-2 rounded-full px-2.5 py-0.5 text-xs font-semibold',
                STATUS_CLASS[v.status],
              )}
            >
              {STATUS_LABEL[v.status]}
            </span>
          </p>
          <p className="text-sm text-muted-foreground">
            NRP {v.nrp} · angkatan {v.batchYear} · {v.user.email} · diajukan{' '}
            {formatDay(v.createdAt)}
          </p>
          {v.reason && <p className="text-sm">Alasan: {v.reason}</p>}
        </div>
        {!asking && (
          <div className="flex gap-2">
            {v.status === 'PENDING' && (
              <>
                <Button size="sm" disabled={decide.isPending} onClick={() => void run('approve')}>
                  Setujui
                </Button>
                <Button size="sm" variant="outline" onClick={() => setAsking('reject')}>
                  Tolak
                </Button>
              </>
            )}
            {v.status === 'APPROVED' && (
              <Button size="sm" variant="outline" onClick={() => setAsking('revoke')}>
                Cabut
              </Button>
            )}
          </div>
        )}
      </div>
      {asking && (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (reason.trim().length < 10) return setError('Alasan minimal 10 karakter.');
            void run(asking, reason.trim());
          }}
        >
          <Input
            aria-label="Alasan"
            placeholder={asking === 'reject' ? 'Alasan penolakan' : 'Alasan pencabutan'}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="h-8 flex-[1_1_280px]"
          />
          <Button size="sm" variant="destructive" type="submit" disabled={decide.isPending}>
            {asking === 'reject' ? 'Tolak' : 'Cabut'}
          </Button>
          <Button size="sm" variant="outline" type="button" onClick={() => setAsking(null)}>
            Batal
          </Button>
        </form>
      )}
      <ErrorText>{error}</ErrorText>
    </li>
  );
}
