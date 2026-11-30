import { ArrowLeft, Paperclip } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Pager } from '@/components/pager';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/features/auth/auth-context';
import { FormField } from '@/features/auth/form-field';
import { downloadEvidence, EVIDENCE_ACCEPT } from '@/features/evidence/evidence';
import { ErrorText } from '@/features/org/org-forms';
import { dayInput, formatDateTime, formatDay, formatRupiah } from '@/features/proker/labels';
import {
  isEdd,
  merchErrorMessage,
  METHOD_LABEL,
  recordsDeposits,
  useCancelSale,
  useCreateDeposit,
  useDeposits,
  useReport,
  useSales,
  type DayRange,
} from './merch-api';

/** The first day of this WIB month and today, as the default report range. */
function thisMonth(): DayRange {
  const today = dayInput(new Date().toISOString());
  return { from: `${today.slice(0, 8)}01`, to: today };
}

/** US-19.4: the sales report, the sales behind it and the profit deposits. EDD and the Sekjen Keuangan. */
export function MerchReportPage() {
  const { state } = useAuth();
  const [range, setRange] = useState<DayRange>(thisMonth);
  const report = useReport(range);
  if (state.status !== 'authenticated') return null;
  const r = report.data;

  return (
    <section className="flex flex-col gap-6">
      <Link to="/merch" className="flex items-center gap-1 text-sm text-muted-foreground">
        <ArrowLeft className="size-4" aria-hidden="true" /> Katalog merch
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-3xl font-bold tracking-tight">Laporan merch</h1>
        <div className="flex gap-2">
          <Input
            type="date"
            aria-label="Dari tanggal"
            className="h-9 w-40"
            value={range.from ?? ''}
            onChange={(e) => setRange((x) => ({ ...x, from: e.target.value || undefined }))}
          />
          <Input
            type="date"
            aria-label="Sampai tanggal"
            className="h-9 w-40"
            value={range.to ?? ''}
            onChange={(e) => setRange((x) => ({ ...x, to: e.target.value || undefined }))}
          />
        </div>
      </div>
      {report.isError && <ErrorText>{merchErrorMessage(report.error)}</ErrorText>}
      {r && (
        <>
          <dl className="grid gap-3 sm:grid-cols-4">
            {(
              [
                ['Pendapatan', r.totals.revenue],
                ['Harga pokok', r.totals.cost],
                ['Laba', r.totals.profit],
                ['Disetor ke kas', r.deposited],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="rounded-xl border border-border bg-card p-4">
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="text-xl font-bold tabular-nums">{formatRupiah(value)}</dd>
              </div>
            ))}
          </dl>
          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full text-sm">
              <thead className="text-left text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 font-medium">Produk</th>
                  <th className="px-4 py-2 text-right font-medium">Terjual</th>
                  <th className="px-4 py-2 text-right font-medium">Pendapatan</th>
                  <th className="px-4 py-2 text-right font-medium">Pokok</th>
                  <th className="px-4 py-2 text-right font-medium">Laba</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {r.products.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-3 text-muted-foreground">
                      Tidak ada penjualan pada rentang ini.
                    </td>
                  </tr>
                )}
                {r.products.map((p) => (
                  <tr key={p.productId} className="border-t border-border">
                    <td className="px-4 py-2">{p.productName}</td>
                    <td className="px-4 py-2 text-right">{p.quantity}</td>
                    <td className="px-4 py-2 text-right">{formatRupiah(p.revenue)}</td>
                    <td className="px-4 py-2 text-right">{formatRupiah(p.cost)}</td>
                    <td className="px-4 py-2 text-right font-semibold">{formatRupiah(p.profit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <Sales range={range} canCancel={isEdd(state.user)} />
      <Deposits canRecord={recordsDeposits(state.user)} />
    </section>
  );
}

function Sales({ range, canCancel }: { range: DayRange; canCancel: boolean }) {
  const [page, setPage] = useState(1);
  const sales = useSales({ ...range, page });
  const cancel = useCancelSale();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-xl font-bold">Penjualan</h2>
      <ErrorText>{error}</ErrorText>
      {sales.data?.data.length === 0 && (
        <p className="text-sm text-muted-foreground">Belum ada penjualan pada rentang ini.</p>
      )}
      {!!sales.data?.data.length && (
        <ul className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card text-sm">
          {sales.data.data.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
              <span className={s.cancelledAt ? 'text-muted-foreground line-through' : ''}>
                {s.variant.product.name} ({s.variant.name}) × {s.quantity} ·{' '}
                {formatRupiah(s.unitPrice * s.quantity)} · {METHOD_LABEL[s.method]}
                {s.buyerName && ` · ${s.buyerName}`}
              </span>
              <span className="flex items-center gap-2 text-muted-foreground">
                {formatDateTime(s.soldAt)} · {s.createdBy.name}
                {s.cancelledAt ? (
                  <span className="font-semibold">Dibatalkan</span>
                ) : (
                  canCancel && (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={cancel.isPending}
                      onClick={() => {
                        setError(null);
                        cancel
                          .mutateAsync(s.id)
                          .catch((e: unknown) => setError(merchErrorMessage(e)));
                      }}
                    >
                      Batalkan
                    </Button>
                  )
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      <Pager meta={sales.data?.meta} onPage={setPage} />
    </div>
  );
}

function Deposits({ canRecord }: { canRecord: boolean }) {
  const [page, setPage] = useState(1);
  const deposits = useDeposits(page);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xl font-bold">Setoran laba ke kas HMTC</h2>
        {canRecord && !adding && (
          <Button size="sm" onClick={() => setAdding(true)}>
            Catat setoran
          </Button>
        )}
      </div>
      {adding && <DepositForm onDone={() => setAdding(false)} />}
      <ErrorText>{error}</ErrorText>
      {deposits.data?.data.length === 0 && (
        <p className="text-sm text-muted-foreground">Belum ada setoran.</p>
      )}
      {!!deposits.data?.data.length && (
        <ul className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card text-sm">
          {deposits.data.data.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
              <span>
                <b>{formatRupiah(d.amount)}</b> · {formatDay(d.depositedOn)}
                {d.note && ` · ${d.note}`}
              </span>
              <span className="flex items-center gap-2 text-muted-foreground">
                {d.createdBy.name}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    void downloadEvidence(
                      `/profit-deposits/${d.id}/proof`,
                      d.proof.originalName,
                    ).catch(() => setError('Bukti tidak bisa diunduh.'))
                  }
                >
                  <Paperclip className="size-4" aria-hidden="true" /> Bukti
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <Pager meta={deposits.data?.meta} onPage={setPage} />
    </div>
  );
}

function DepositForm({ onDone }: { onDone: () => void }) {
  const create = useCreateDeposit();
  const [depositedOn, setDepositedOn] = useState(dayInput(new Date().toISOString()));
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [proof, setProof] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!proof) return setError('Lampirkan bukti setoran.');
        setError(null);
        create
          .mutateAsync({ depositedOn, amount: Number(amount), note: note.trim(), proof })
          .then(onDone)
          .catch((err: unknown) => setError(merchErrorMessage(err)));
      }}
    >
      <ErrorText>{error}</ErrorText>
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField id="deposit-day" label="Tanggal setor">
          <Input
            id="deposit-day"
            type="date"
            value={depositedOn}
            onChange={(e) => setDepositedOn(e.target.value)}
          />
        </FormField>
        <FormField id="deposit-amount" label="Jumlah (Rp)">
          <Input
            id="deposit-amount"
            inputMode="numeric"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </FormField>
        <FormField id="deposit-note" label="Catatan (opsional)">
          <Input id="deposit-note" value={note} onChange={(e) => setNote(e.target.value)} />
        </FormField>
        <FormField id="deposit-proof" label="Bukti setoran" hint="Foto atau PDF · maks 10 MB">
          <input
            id="deposit-proof"
            type="file"
            accept={EVIDENCE_ACCEPT}
            className="text-sm"
            onChange={(e) => setProof(e.target.files?.[0] ?? null)}
          />
        </FormField>
      </div>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={create.isPending}>
          Simpan
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onDone}>
          Batal
        </Button>
      </div>
    </form>
  );
}
