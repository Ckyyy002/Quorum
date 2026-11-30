import { BarChart3, Search, Shirt } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Pager } from '@/components/pager';
import { Button, buttonVariants } from '@/components/ui/button';
import { useAuth } from '@/features/auth/auth-context';
import { ErrorText } from '@/features/org/org-forms';
import { formatRupiah } from '@/features/proker/labels';
import { cn } from '@/lib/utils';
import {
  AVAILABILITY_LABEL,
  isEdd,
  merchErrorMessage,
  seesMoney,
  usePhotoUrl,
  useProducts,
  type Availability,
  type Product,
} from './merch-api';
import { ProductForm } from './product-form';

const AVAILABILITY_CLASS: Record<Availability, string> = {
  TERSEDIA: 'bg-success/15 text-success',
  HAMPIR_HABIS: 'bg-brand-yellow/30 text-foreground',
  HABIS: 'bg-muted text-muted-foreground line-through',
};

export function AvailabilityBadge(props: { name: string; availability: Availability }) {
  return (
    <span
      className={cn(
        'rounded-full px-2.5 py-0.5 text-xs font-semibold',
        AVAILABILITY_CLASS[props.availability],
      )}
      title={AVAILABILITY_LABEL[props.availability]}
    >
      {props.name} · {AVAILABILITY_LABEL[props.availability]}
    </span>
  );
}

/** US-19.3: the merch catalogue. Buying happens offline; EDD adds products here. */
export function MerchPage() {
  const { state } = useAuth();
  const [query, setQuery] = useState<{ archived?: boolean; q?: string; page: number }>({ page: 1 });
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const list = useProducts(query);
  if (state.status !== 'authenticated') return null;
  const edd = isEdd(state.user);

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Merch HMTC</h1>
          <p className="text-muted-foreground">
            Katalog Departemen EDD. Pembelian dilakukan langsung ke pengurus EDD.
          </p>
        </div>
        <div className="flex gap-2">
          {seesMoney(state.user) && (
            <Link to="/merch/laporan" className={buttonVariants({ variant: 'outline' })}>
              <BarChart3 className="size-4" aria-hidden="true" /> Laporan
            </Link>
          )}
          {edd && !adding && <Button onClick={() => setAdding(true)}>Tambah produk</Button>}
        </div>
      </div>
      {adding && <ProductForm onDone={() => setAdding(false)} />}

      <div className="flex flex-wrap items-center gap-3">
        <form
          role="search"
          className="flex h-9 flex-[1_1_220px] items-center gap-2 rounded-lg border border-input bg-card px-3 text-muted-foreground"
          onSubmit={(e) => {
            e.preventDefault();
            setQuery((q) => ({ ...q, q: search.trim() || undefined, page: 1 }));
          }}
        >
          <Search className="size-4" aria-hidden="true" />
          <input
            type="search"
            aria-label="Cari produk"
            placeholder="Cari produk…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none"
          />
        </form>
        {edd && (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={!!query.archived}
              onChange={(e) =>
                setQuery((q) => ({ ...q, archived: e.target.checked || undefined, page: 1 }))
              }
            />
            Tampilkan yang diarsipkan
          </label>
        )}
      </div>

      {list.isError && <ErrorText>{merchErrorMessage(list.error)}</ErrorText>}
      {list.data?.data.length === 0 && (
        <p className="text-sm text-muted-foreground">Belum ada produk.</p>
      )}
      {!!list.data?.data.length && (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {list.data.data.map((p) => (
            <ProductCard key={p.id} p={p} />
          ))}
        </ul>
      )}
      <Pager meta={list.data?.meta} onPage={(page) => setQuery((q) => ({ ...q, page }))} />
    </section>
  );
}

function ProductCard({ p }: { p: Product }) {
  const url = usePhotoUrl(p.id, p.photos[0]?.id);
  return (
    <li>
      <Link
        to={`/merch/${p.id}`}
        className="flex h-full flex-col overflow-hidden rounded-xl border border-border bg-card hover:bg-accent"
      >
        {url ? (
          <img src={url} alt="" className="aspect-square w-full object-cover" />
        ) : (
          <div className="grid aspect-square w-full place-items-center bg-muted">
            <Shirt className="size-10 text-muted-foreground" aria-hidden="true" />
          </div>
        )}
        <div className="flex flex-col gap-2 p-4">
          <p className="font-semibold">{p.name}</p>
          <p className="text-lg font-bold">{formatRupiah(p.price)}</p>
          <div className="flex flex-wrap gap-1">
            {p.variants.map((v) => (
              <AvailabilityBadge key={v.id} name={v.name} availability={v.availability} />
            ))}
          </div>
        </div>
      </Link>
    </li>
  );
}
