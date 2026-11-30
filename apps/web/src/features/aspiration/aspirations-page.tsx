import { Search } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Pager } from '@/components/pager';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/features/auth/auth-context';
import { ErrorText, selectClass } from '@/features/org/org-forms';
import { formatDay } from '@/features/proker/labels';
import { cn } from '@/lib/utils';
import {
  aspirationErrorMessage,
  CATEGORY_LABEL,
  isSw,
  STATUS_LABEL,
  useAspirations,
  useAspirationStats,
  useTrackAspiration,
  type Aspiration,
  type AspirationCategory,
  type AspirationQuery,
  type AspirationStatus,
} from './aspiration-api';
import { AspirationForm } from './aspiration-form';

const STATUS_CLASS: Record<AspirationStatus, string> = {
  RECEIVED: 'bg-chart-1/15 text-chart-1',
  IN_PROGRESS: 'bg-brand-yellow/30 text-foreground',
  FORWARDED: 'bg-chart-2/15 text-chart-2',
  RESOLVED: 'bg-success/15 text-success',
  REJECTED: 'bg-destructive/10 text-destructive',
};

export function StatusBadge({ status }: { status: AspirationStatus }) {
  return (
    <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-semibold', STATUS_CLASS[status])}>
      {STATUS_LABEL[status]}
    </span>
  );
}

type Tab = 'all' | 'mine' | 'track';

/** US-16.1, 16.3, 16.4: browse everyone's aspirations (never the author), mine, or one by code. */
export function AspirationsPage() {
  const { state } = useAuth();
  const [tab, setTab] = useState<Tab>('all');
  const [writing, setWriting] = useState(false);
  if (state.status !== 'authenticated') return null;
  const sw = isSw(state.user);

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Aspirasi</h1>
          <p className="text-muted-foreground">
            Sampaikan aspirasi ke Departemen SW. Daftar ini terbuka untuk Mahasiswa TC tanpa nama
            pengirim.
          </p>
        </div>
        {!writing && <Button onClick={() => setWriting(true)}>Kirim aspirasi</Button>}
      </div>
      {writing && <AspirationForm onDone={() => setWriting(false)} />}
      <Stats />

      <div role="tablist" className="flex gap-1 border-b border-border">
        {(
          [
            ['all', sw ? 'Semua (termasuk tersembunyi)' : 'Semua'],
            ['mine', 'Aspirasiku'],
            ['track', 'Lacak kode'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={cn(
              '-mb-px border-b-2 px-3 py-2 text-sm font-semibold',
              tab === key
                ? 'border-navy text-foreground'
                : 'border-transparent text-muted-foreground',
            )}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'track' ? <Track /> : <List key={tab} mine={tab === 'mine'} />}
    </section>
  );
}

function Stats() {
  const stats = useAspirationStats();
  if (!stats.data) return null;
  const total = Object.values(stats.data.byStatus).reduce((a, b) => a + b, 0);
  return (
    <dl className="flex flex-wrap gap-2 text-sm">
      <div className="rounded-lg border border-border bg-card px-3 py-2">
        <dt className="text-muted-foreground">Total</dt>
        <dd className="text-lg font-bold">{total}</dd>
      </div>
      {(Object.keys(STATUS_LABEL) as AspirationStatus[]).map((s) => (
        <div key={s} className="rounded-lg border border-border bg-card px-3 py-2">
          <dt className="text-muted-foreground">{STATUS_LABEL[s]}</dt>
          <dd className="text-lg font-bold">{stats.data.byStatus[s] ?? 0}</dd>
        </div>
      ))}
      {(Object.keys(CATEGORY_LABEL) as AspirationCategory[]).map((c) => (
        <div key={c} className="rounded-lg border border-dashed border-border px-3 py-2">
          <dt className="text-muted-foreground">{CATEGORY_LABEL[c]}</dt>
          <dd className="font-semibold">{stats.data.byCategory[c] ?? 0}</dd>
        </div>
      ))}
    </dl>
  );
}

function List({ mine }: { mine: boolean }) {
  const [query, setQuery] = useState<AspirationQuery>({ page: 1 });
  const [search, setSearch] = useState('');
  const list = useAspirations(query, mine);
  const filter = (patch: Partial<AspirationQuery>) =>
    setQuery((q) => ({ ...q, ...patch, page: 1 }));

  return (
    <div className="flex flex-col gap-4">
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
            aria-label="Cari aspirasi"
            placeholder="Cari judul atau isi…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none"
          />
        </form>
        <select
          aria-label="Filter kategori"
          className={cn(selectClass, 'w-auto')}
          value={query.category ?? ''}
          onChange={(e) =>
            filter({ category: (e.target.value || undefined) as AspirationCategory | undefined })
          }
        >
          <option value="">Kategori: Semua</option>
          {(Object.keys(CATEGORY_LABEL) as AspirationCategory[]).map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABEL[c]}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter status"
          className={cn(selectClass, 'w-auto')}
          value={query.status ?? ''}
          onChange={(e) =>
            filter({ status: (e.target.value || undefined) as AspirationStatus | undefined })
          }
        >
          <option value="">Status: Semua</option>
          {(Object.keys(STATUS_LABEL) as AspirationStatus[]).map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
      </div>
      {list.isError && <ErrorText>{aspirationErrorMessage(list.error)}</ErrorText>}
      {list.data?.data.length === 0 && (
        <p className="text-sm text-muted-foreground">
          {mine ? 'Belum ada aspirasi bernama darimu.' : 'Tidak ada aspirasi yang cocok.'}
        </p>
      )}
      {!!list.data?.data.length && (
        <ul className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card">
          {list.data.data.map((a) => (
            <AspirationRow key={a.id} a={a} />
          ))}
        </ul>
      )}
      <Pager meta={list.data?.meta} onPage={(page) => setQuery((q) => ({ ...q, page }))} />
    </div>
  );
}

function AspirationRow({ a }: { a: Aspiration }) {
  return (
    <li>
      <Link to={`/aspirasi/${a.id}`} className="flex flex-col gap-1 px-4 py-3 hover:bg-accent">
        <p className="flex flex-wrap items-center gap-2 font-semibold">
          {a.title}
          <StatusBadge status={a.status} />
          {a.hiddenAt && (
            <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs text-muted-foreground">
              Disembunyikan
            </span>
          )}
        </p>
        <p className="line-clamp-2 text-sm text-muted-foreground">{a.body}</p>
        <p className="text-xs text-muted-foreground">
          {CATEGORY_LABEL[a.category]} · {formatDay(a.createdAt)} · {a.responses.length} tanggapan
          {a.trackingCode && ` · kode ${a.trackingCode}`}
          {a.author !== undefined && ` · ${a.author?.name ?? 'Anonim'}`}
        </p>
      </Link>
    </li>
  );
}

function Track() {
  const [input, setInput] = useState('');
  const [code, setCode] = useState<string | null>(null);
  const found = useTrackAspiration(code);

  return (
    <div className="flex flex-col gap-4">
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setCode(input.trim().toUpperCase() || null);
        }}
      >
        <Input
          aria-label="Kode lacak"
          placeholder="ASP-XXXX-XXXX"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          className="h-9 w-48 font-mono"
        />
        <Button type="submit" size="sm">
          Lacak
        </Button>
      </form>
      {found.isError && <ErrorText>{aspirationErrorMessage(found.error)}</ErrorText>}
      {found.data && (
        <ul className="rounded-xl border border-border bg-card">
          <AspirationRow a={found.data} />
        </ul>
      )}
    </div>
  );
}
