import { Shirt } from 'lucide-react';
import { Link } from 'react-router';
import { formatRupiah } from '@/features/proker/labels';
import { useProducts } from './merch-api';

/** US-14.3: the Mahasiswa TC home shows three catalogue products and whether any size is still in stock. */
export function MerchCard() {
  const products = useProducts({ page: 1 }, 3);
  const items = products.data?.data ?? [];

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5">
      <Link to="/merch" className="flex items-center gap-2 text-lg font-bold hover:underline">
        <Shirt className="size-5 text-primary" aria-hidden="true" /> Merch HMTC
      </Link>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">Belum ada produk di katalog.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2 text-sm">
              <Link to={`/merch/${p.id}`} className="truncate hover:underline">
                {p.name}
              </Link>
              <span className="shrink-0 text-muted-foreground">
                {p.variants.some((v) => v.availability !== 'HABIS')
                  ? formatRupiah(p.price)
                  : 'Habis'}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
