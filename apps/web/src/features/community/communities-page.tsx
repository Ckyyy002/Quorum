import { CalendarDays, MapPin, Search } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Pager } from '@/components/pager';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/features/auth/auth-context';
import { ErrorText, selectClass } from '@/features/org/org-forms';
import { formatDateTime } from '@/features/proker/labels';
import { cn } from '@/lib/utils';
import {
  communityErrorMessage,
  isSti,
  KIND_LABEL,
  useCommunities,
  useCommunityEvents,
  type CommunityKind,
  type CommunityQuery,
  type EventQuery,
} from './community-api';
import { CommunityForm } from './community-forms';

type Tab = 'upcoming' | 'past' | 'communities';

/** US-18.3: upcoming community events, the archive of past ones, and the communities themselves. */
export function CommunitiesPage() {
  const { state } = useAuth();
  const [tab, setTab] = useState<Tab>('upcoming');
  if (state.status !== 'authenticated') return null;

  return (
    <section className="flex flex-col gap-5">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Komunitas</h1>
        <p className="text-muted-foreground">
          Komunitas olahraga, e-sport, dan lainnya yang dikelola Departemen STI, beserta acaranya.
        </p>
      </div>
      <div role="tablist" className="flex gap-1 border-b border-border">
        {(
          [
            ['upcoming', 'Acara mendatang'],
            ['past', 'Arsip acara'],
            ['communities', 'Daftar komunitas'],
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
      {tab === 'communities' ? (
        <CommunityList sti={isSti(state.user)} />
      ) : (
        <EventFilters key={tab} past={tab === 'past'} />
      )}
    </section>
  );
}

function EventFilters({ past }: { past: boolean }) {
  const [query, setQuery] = useState<EventQuery>({ past, page: 1 });
  const communities = useCommunities({ page: 1 }, 50);
  const filter = (patch: Partial<EventQuery>) => setQuery((q) => ({ ...q, ...patch, page: 1 }));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        <select
          aria-label="Filter komunitas"
          className={cn(selectClass, 'w-auto')}
          value={query.communityId ?? ''}
          onChange={(e) => filter({ communityId: e.target.value || undefined })}
        >
          <option value="">Komunitas: Semua</option>
          {communities.data?.data.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter jenis"
          className={cn(selectClass, 'w-auto')}
          value={query.kind ?? ''}
          onChange={(e) =>
            filter({ kind: (e.target.value || undefined) as CommunityKind | undefined })
          }
        >
          <option value="">Jenis: Semua</option>
          {(Object.keys(KIND_LABEL) as CommunityKind[]).map((k) => (
            <option key={k} value={k}>
              {KIND_LABEL[k]}
            </option>
          ))}
        </select>
        <Input
          type="date"
          aria-label="Mulai dari tanggal"
          className="h-9 w-40"
          onChange={(e) => filter({ from: e.target.value || undefined })}
        />
        <Input
          type="date"
          aria-label="Sampai tanggal"
          className="h-9 w-40"
          onChange={(e) => filter({ to: e.target.value || undefined })}
        />
      </div>
      <EventList query={query} onPage={(page) => setQuery((q) => ({ ...q, page }))} />
    </div>
  );
}

/** Event cards for a query; also used on a community's page. */
export function EventList(props: { query: EventQuery; onPage: (page: number) => void }) {
  const events = useCommunityEvents(props.query);
  return (
    <>
      {events.isError && <ErrorText>{communityErrorMessage(events.error)}</ErrorText>}
      {events.data?.data.length === 0 && (
        <p className="text-sm text-muted-foreground">
          {props.query.past ? 'Belum ada acara yang selesai.' : 'Belum ada acara mendatang.'}
        </p>
      )}
      {!!events.data?.data.length && (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {events.data.data.map((e) => (
            <li key={e.id}>
              <Link
                to={`/komunitas/acara/${e.id}`}
                className="flex h-full flex-col gap-1 rounded-xl border border-border bg-card p-4 hover:bg-accent"
              >
                <p className="font-semibold">{e.title}</p>
                <p className="text-sm text-muted-foreground">
                  {e.community.name} · {KIND_LABEL[e.community.kind]}
                </p>
                <p className="mt-auto flex items-center gap-1.5 text-sm">
                  <CalendarDays className="size-4 text-muted-foreground" aria-hidden="true" />
                  {formatDateTime(e.startsAt)}
                </p>
                <p className="flex items-center gap-1.5 text-sm">
                  <MapPin className="size-4 text-muted-foreground" aria-hidden="true" />
                  {e.place}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Pager meta={events.data?.meta} onPage={props.onPage} />
    </>
  );
}

function CommunityList({ sti }: { sti: boolean }) {
  const [query, setQuery] = useState<CommunityQuery>({ page: 1 });
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const list = useCommunities(query);
  const filter = (patch: Partial<CommunityQuery>) => setQuery((q) => ({ ...q, ...patch, page: 1 }));

  return (
    <div className="flex flex-col gap-4">
      {adding && <CommunityForm onDone={() => setAdding(false)} />}
      <div className="flex flex-wrap gap-2">
        <form
          role="search"
          className="flex h-9 flex-[1_1_220px] items-center gap-2 rounded-lg border border-input bg-card px-3 text-muted-foreground"
          onSubmit={(e) => {
            e.preventDefault();
            filter({ q: search.trim() || undefined });
          }}
        >
          <Search className="size-4" aria-hidden="true" />
          <input
            type="search"
            aria-label="Cari komunitas"
            placeholder="Cari nama komunitas…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none"
          />
        </form>
        <select
          aria-label="Filter jenis"
          className={cn(selectClass, 'w-auto')}
          value={query.kind ?? ''}
          onChange={(e) =>
            filter({ kind: (e.target.value || undefined) as CommunityKind | undefined })
          }
        >
          <option value="">Jenis: Semua</option>
          {(Object.keys(KIND_LABEL) as CommunityKind[]).map((k) => (
            <option key={k} value={k}>
              {KIND_LABEL[k]}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={!!query.archived}
            onChange={(e) => filter({ archived: e.target.checked || undefined })}
          />
          Tampilkan yang diarsipkan
        </label>
        {sti && !adding && (
          <Button size="sm" onClick={() => setAdding(true)}>
            Tambah komunitas
          </Button>
        )}
      </div>
      {list.isError && <ErrorText>{communityErrorMessage(list.error)}</ErrorText>}
      {list.data?.data.length === 0 && (
        <p className="text-sm text-muted-foreground">Tidak ada komunitas yang cocok.</p>
      )}
      {!!list.data?.data.length && (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {list.data.data.map((c) => (
            <li key={c.id}>
              <Link
                to={`/komunitas/${c.id}`}
                className="flex h-full flex-col gap-1 rounded-xl border border-border bg-card p-4 hover:bg-accent"
              >
                <p className="font-semibold">{c.name}</p>
                <p className="text-sm text-muted-foreground">{KIND_LABEL[c.kind]}</p>
                <p className="line-clamp-2 text-sm">{c.description}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Pager meta={list.data?.meta} onPage={(page) => setQuery((q) => ({ ...q, page }))} />
    </div>
  );
}
