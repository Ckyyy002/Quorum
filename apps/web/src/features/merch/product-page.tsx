import { ArrowLeft, ImagePlus, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { Pager } from '@/components/pager';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/features/auth/auth-context';
import { ErrorText, selectClass } from '@/features/org/org-forms';
import { formatDateTime, formatRupiah } from '@/features/proker/labels';
import { AvailabilityBadge } from './merch-page';
import {
  isEdd,
  MAX_PHOTOS,
  merchErrorMessage,
  METHOD_LABEL,
  REASON_LABEL,
  seesMoney,
  useAddVariant,
  useArchiveProduct,
  useDeletePhoto,
  useMovements,
  usePhotoUrl,
  useProduct,
  useRestock,
  useSell,
  useUploadPhoto,
  type PaymentMethod,
  type Product,
} from './merch-api';
import { ProductForm } from './product-form';

/** US-19.1–19.3: one product; EDD keeps its photos, variants, stock and sales here. */
export function ProductPage() {
  const { id = '' } = useParams();
  const { state } = useAuth();
  const product = useProduct(id);
  const [editing, setEditing] = useState(false);
  if (state.status !== 'authenticated') return null;
  const p = product.data;
  const edd = isEdd(state.user);
  const money = seesMoney(state.user);

  return (
    <section className="flex flex-col gap-5">
      <Link to="/merch" className="flex items-center gap-1 text-sm text-muted-foreground">
        <ArrowLeft className="size-4" aria-hidden="true" /> Katalog merch
      </Link>
      {product.isError && <ErrorText>{merchErrorMessage(product.error)}</ErrorText>}
      {p && editing && <ProductForm current={p} onDone={() => setEditing(false)} />}
      {p && !editing && (
        <div className="grid gap-6 md:grid-cols-[280px_minmax(0,1fr)]">
          <Photos p={p} edd={edd && !p.archivedAt} />
          <div className="flex flex-col gap-3">
            <h1 className="text-3xl font-bold tracking-tight">
              {p.name}
              {p.archivedAt && (
                <span className="ml-3 rounded-full bg-muted px-2.5 py-0.5 align-middle text-xs font-semibold text-muted-foreground">
                  Diarsipkan
                </span>
              )}
            </h1>
            <p className="text-2xl font-bold">{formatRupiah(p.price)}</p>
            {money && p.costPrice !== undefined && (
              <p className="text-sm text-muted-foreground">
                Harga pokok {formatRupiah(p.costPrice)} · laba per item{' '}
                {formatRupiah(p.price - p.costPrice)}
              </p>
            )}
            <p className="whitespace-pre-line">{p.description}</p>
            <div className="flex flex-wrap gap-1">
              {p.variants.map((v) => (
                <AvailabilityBadge key={v.id} name={v.name} availability={v.availability} />
              ))}
            </div>
            {edd && <EddPanel p={p} onEdit={() => setEditing(true)} />}
          </div>
        </div>
      )}
      {p && edd && <MovementLog productId={p.id} />}
    </section>
  );
}

function Photo(props: { productId: string; photoId: string; onDelete?: () => void }) {
  const url = usePhotoUrl(props.productId, props.photoId);
  return (
    <div className="relative">
      {url ? (
        <img
          src={url}
          alt=""
          className="aspect-square w-full rounded-xl border border-border object-cover"
        />
      ) : (
        <div className="aspect-square w-full animate-pulse rounded-xl bg-muted" />
      )}
      {props.onDelete && (
        <Button
          size="sm"
          variant="destructive"
          className="absolute right-2 top-2"
          aria-label="Hapus foto"
          onClick={props.onDelete}
        >
          <Trash2 className="size-4" />
        </Button>
      )}
    </div>
  );
}

function Photos({ p, edd }: { p: Product; edd: boolean }) {
  const upload = useUploadPhoto(p.id);
  const remove = useDeletePhoto(p.id);
  const [error, setError] = useState<string | null>(null);
  const run = (action: Promise<unknown>) => {
    setError(null);
    action.catch((e: unknown) => setError(merchErrorMessage(e)));
  };

  return (
    <div className="flex flex-col gap-2">
      {p.photos.map((photo) => (
        <Photo
          key={photo.id}
          productId={p.id}
          photoId={photo.id}
          onDelete={edd ? () => run(remove.mutateAsync(photo.id)) : undefined}
        />
      ))}
      {edd && p.photos.length < MAX_PHOTOS && (
        <label className="flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-card px-3 text-sm hover:bg-accent">
          <ImagePlus className="size-4 text-muted-foreground" aria-hidden="true" />
          Tambah foto ({p.photos.length}/{MAX_PHOTOS}, maks 2 MB)
          <input
            type="file"
            accept=".jpg,.jpeg,.png,.webp"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) run(upload.mutateAsync(file));
              e.target.value = '';
            }}
          />
        </label>
      )}
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

type Action = 'sell' | 'restock' | 'variant' | null;

/** EDD's actions: record a sale, restock, add a variant, edit, archive. Each one is a small inline form. */
function EddPanel({ p, onEdit }: { p: Product; onEdit: () => void }) {
  const [action, setAction] = useState<Action>(null);
  const archive = useArchiveProduct(p.id);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-3 border-t border-border pt-4">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-muted-foreground">
            <tr>
              <th className="py-1 pr-4 font-medium">Varian</th>
              <th className="py-1 font-medium">Stok</th>
            </tr>
          </thead>
          <tbody>
            {p.variants.map((v) => (
              <tr key={v.id} className="border-t border-border">
                <td className="py-1 pr-4">{v.name}</td>
                <td className="py-1 tabular-nums">{v.stock}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ErrorText>{error}</ErrorText>
      {!p.archivedAt && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => setAction('sell')}>
            Catat penjualan
          </Button>
          <Button size="sm" variant="outline" onClick={() => setAction('restock')}>
            Restock
          </Button>
          <Button size="sm" variant="outline" onClick={() => setAction('variant')}>
            Tambah varian
          </Button>
          <Button size="sm" variant="outline" onClick={onEdit}>
            Ubah
          </Button>
          {confirming ? (
            <>
              <Button
                size="sm"
                variant="destructive"
                disabled={archive.isPending}
                onClick={() =>
                  void archive
                    .mutateAsync()
                    .then(() => setConfirming(false))
                    .catch((e: unknown) => setError(merchErrorMessage(e)))
                }
              >
                Ya, arsipkan
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
                Batal
              </Button>
            </>
          ) : (
            <Button size="sm" variant="destructive" onClick={() => setConfirming(true)}>
              Arsipkan
            </Button>
          )}
        </div>
      )}
      {action === 'sell' && <SaleForm p={p} onDone={() => setAction(null)} />}
      {action === 'restock' && <RestockForm p={p} onDone={() => setAction(null)} />}
      {action === 'variant' && <VariantForm p={p} onDone={() => setAction(null)} />}
    </div>
  );
}

/** Shared frame for the three small forms: error line, Simpan and Batal. */
function InlineForm(props: {
  title: string;
  onSubmit: () => Promise<unknown>;
  onDone: () => void;
  busy: boolean;
  children: ReactNode;
}) {
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        props
          .onSubmit()
          .then(props.onDone)
          .catch((err: unknown) => setError(merchErrorMessage(err)));
      }}
    >
      <h3 className="font-bold">{props.title}</h3>
      <ErrorText>{error}</ErrorText>
      <div className="grid gap-3 sm:grid-cols-2">{props.children}</div>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={props.busy}>
          Simpan
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={props.onDone}>
          Batal
        </Button>
      </div>
    </form>
  );
}

function VariantSelect(props: { p: Product; value: string; onChange: (v: string) => void }) {
  return (
    <select
      aria-label="Varian"
      className={selectClass}
      value={props.value}
      onChange={(e) => props.onChange(e.target.value)}
    >
      {props.p.variants.map((v) => (
        <option key={v.id} value={v.id}>
          {v.name} (stok {v.stock})
        </option>
      ))}
    </select>
  );
}

/** US-19.2: the API refuses (409) a quantity above the stock, even if two people sell at once. */
function SaleForm({ p, onDone }: { p: Product; onDone: () => void }) {
  const sell = useSell();
  const [variantId, setVariantId] = useState(p.variants[0]?.id ?? '');
  const [quantity, setQuantity] = useState('1');
  const [unitPrice, setUnitPrice] = useState(String(p.price));
  const [method, setMethod] = useState<PaymentMethod>('TUNAI');
  const [buyerName, setBuyerName] = useState('');

  return (
    <InlineForm
      title="Catat penjualan"
      busy={sell.isPending}
      onDone={onDone}
      onSubmit={() =>
        sell.mutateAsync({
          variantId,
          quantity: Number(quantity),
          unitPrice: Number(unitPrice),
          method,
          buyerName: buyerName.trim() || undefined,
        })
      }
    >
      <VariantSelect p={p} value={variantId} onChange={setVariantId} />
      <Input
        aria-label="Jumlah"
        inputMode="numeric"
        value={quantity}
        onChange={(e) => setQuantity(e.target.value)}
      />
      <Input
        aria-label="Harga satuan (Rp)"
        inputMode="numeric"
        value={unitPrice}
        onChange={(e) => setUnitPrice(e.target.value)}
      />
      <select
        aria-label="Metode pembayaran"
        className={selectClass}
        value={method}
        onChange={(e) => setMethod(e.target.value as PaymentMethod)}
      >
        {(Object.keys(METHOD_LABEL) as PaymentMethod[]).map((m) => (
          <option key={m} value={m}>
            {METHOD_LABEL[m]}
          </option>
        ))}
      </select>
      <Input
        aria-label="Nama pembeli (opsional)"
        placeholder="Nama pembeli (opsional)"
        value={buyerName}
        onChange={(e) => setBuyerName(e.target.value)}
      />
    </InlineForm>
  );
}

function RestockForm({ p, onDone }: { p: Product; onDone: () => void }) {
  const restock = useRestock();
  const [variantId, setVariantId] = useState(p.variants[0]?.id ?? '');
  const [quantity, setQuantity] = useState('');
  const [note, setNote] = useState('');

  return (
    <InlineForm
      title="Restock"
      busy={restock.isPending}
      onDone={onDone}
      onSubmit={() =>
        restock.mutateAsync({ variantId, quantity: Number(quantity), note: note.trim() })
      }
    >
      <VariantSelect p={p} value={variantId} onChange={setVariantId} />
      <Input
        aria-label="Jumlah tambahan"
        placeholder="Jumlah"
        inputMode="numeric"
        value={quantity}
        onChange={(e) => setQuantity(e.target.value)}
      />
      <Input
        aria-label="Catatan"
        placeholder="Catatan, mis. produksi batch 2"
        className="sm:col-span-2"
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
    </InlineForm>
  );
}

function VariantForm({ p, onDone }: { p: Product; onDone: () => void }) {
  const add = useAddVariant(p.id);
  const [name, setName] = useState('');
  const [stock, setStock] = useState('0');

  return (
    <InlineForm
      title="Tambah varian"
      busy={add.isPending}
      onDone={onDone}
      onSubmit={() => add.mutateAsync({ name: name.trim(), stock: Number(stock) })}
    >
      <Input
        aria-label="Nama varian"
        placeholder="mis. XL"
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <Input
        aria-label="Stok awal"
        inputMode="numeric"
        value={stock}
        onChange={(e) => setStock(e.target.value)}
      />
    </InlineForm>
  );
}

/** US-19.2: the append-only stock log, newest first. */
function MovementLog({ productId }: { productId: string }) {
  const [page, setPage] = useState(1);
  const log = useMovements(productId, page);
  if (!log.data?.data.length) return null;
  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-xl font-bold">Riwayat stok</h2>
      <ul className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card text-sm">
        {log.data.data.map((m) => (
          <li key={m.id} className="flex flex-wrap justify-between gap-2 px-4 py-2">
            <span>
              <b className={m.delta > 0 ? 'text-success' : 'text-destructive'}>
                {m.delta > 0 ? `+${m.delta}` : m.delta}
              </b>{' '}
              {m.variant.name} · {REASON_LABEL[m.reason] ?? m.reason}
              {m.note && ` · ${m.note}`}
            </span>
            <span className="text-muted-foreground">
              {m.createdBy.name} · {formatDateTime(m.createdAt)}
            </span>
          </li>
        ))}
      </ul>
      <Pager meta={log.data.meta} onPage={setPage} />
    </div>
  );
}
