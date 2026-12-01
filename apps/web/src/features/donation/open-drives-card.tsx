import { HandHeart } from 'lucide-react';
import { Link } from 'react-router';
import { formatRupiah } from '@/features/proker/labels';
import { useDrives } from './donation-api';

/** US-14.3: the Mahasiswa TC home shows three open donation drives and how far each has come. */
export function OpenDrivesCard() {
  const drives = useDrives({ status: 'OPEN', page: 1 }, 3);
  const items = drives.data?.data ?? [];

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5">
      <Link to="/donasi" className="flex items-center gap-2 text-lg font-bold hover:underline">
        <HandHeart className="size-5 text-primary" aria-hidden="true" /> Galang dana
      </Link>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">Belum ada penggalangan dana yang dibuka.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-2 text-sm">
              <Link to={`/donasi/${d.id}`} className="truncate hover:underline">
                {d.title}
              </Link>
              <span className="shrink-0 text-muted-foreground">
                {formatRupiah(d.collected)} ({d.percent} %)
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
