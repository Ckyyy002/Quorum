import { Search } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Pager } from '@/components/pager';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/features/auth/auth-context';
import { downloadEvidence } from '@/features/evidence/evidence';
import { ErrorText, selectClass } from '@/features/org/org-forms';
import { formatDay, formatRupiah } from '@/features/proker/labels';
import { cn } from '@/lib/utils';
import { AlumnusForm, CollaborationForm, PartnerForm } from './relations-forms';
import {
  COLLABORATION_KIND_LABEL,
  COLLABORATION_NEXT,
  COLLABORATION_STATUS_LABEL,
  isEa,
  MAX_MOU_BYTES,
  PARTNER_KIND_LABEL,
  relationsErrorMessage,
  REQUEST_NEXT,
  REQUEST_STATUS_LABEL,
  seesRelations,
  useAlumni,
  useCollaborations,
  useMoveCollaboration,
  useMoveRequest,
  usePartners,
  useRelationRequests,
  useUploadMou,
  type Alumnus,
  type Collaboration,
  type CollaborationStatus,
  type Partner,
  type RelationRequest,
  type RequestStatus,
} from './relations-api';

const TABS = [
  ['requests', 'Permintaan'],
  ['collaborations', 'Kerja sama'],
  ['partners', 'Mitra'],
  ['alumni', 'Alumni'],
] as const;
type Tab = (typeof TABS)[number][0];

/** US-21: Departemen EA's books. Read by EA and BPH; written by EA (the API enforces both). */
export function RelationsPage() {
  const { state } = useAuth();
  const [tab, setTab] = useState<Tab>('requests');
  if (state.status !== 'authenticated') return null;
  if (!seesRelations(state.user)) {
    return <ErrorText>Halaman relasi hanya untuk Departemen EA dan BPH.</ErrorText>;
  }
  const ea = isEa(state.user);

  return (
    <section className="flex flex-col gap-5">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Relasi</h1>
        <p className="text-muted-foreground">
          Mitra, alumni, dan kerja sama yang dikelola Departemen EA, serta permintaan relasi dari
          departemen.
        </p>
      </div>
      <div role="tablist" className="flex gap-1 border-b border-border">
        {TABS.map(([key, label]) => (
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
      {tab === 'requests' && <RequestsTab ea={ea} />}
      {tab === 'collaborations' && <CollaborationsTab ea={ea} />}
      {tab === 'partners' && <PartnersTab ea={ea} />}
      {tab === 'alumni' && <AlumniTab ea={ea} />}
    </section>
  );
}

/** Search box, optional filters, an "add" button for EA, and the add form when open. */
function Toolbar(props: {
  placeholder: string;
  onSearch: (q: string | undefined) => void;
  addLabel?: string;
  onAdd?: () => void;
  children?: ReactNode;
}) {
  const [search, setSearch] = useState('');
  return (
    <div className="flex flex-wrap gap-2">
      <form
        role="search"
        className="flex h-9 flex-[1_1_220px] items-center gap-2 rounded-lg border border-input bg-card px-3 text-muted-foreground"
        onSubmit={(e) => {
          e.preventDefault();
          props.onSearch(search.trim() || undefined);
        }}
      >
        <Search className="size-4" aria-hidden="true" />
        <input
          type="search"
          aria-label={props.placeholder}
          placeholder={props.placeholder}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none"
        />
      </form>
      {props.children}
      {props.onAdd && <Button onClick={props.onAdd}>{props.addLabel}</Button>}
    </div>
  );
}

function Row({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <li
      className={cn('flex flex-col gap-1 rounded-xl border border-border bg-card p-4', className)}
    >
      {children}
    </li>
  );
}

function ListState(props: { error: unknown; empty: boolean; emptyText: string }) {
  if (props.error) return <ErrorText>{relationsErrorMessage(props.error)}</ErrorText>;
  if (props.empty) return <p className="text-sm text-muted-foreground">{props.emptyText}</p>;
  return null;
}

/** US-21.4: EA's inbox, nearest deadline first. */
function RequestsTab({ ea }: { ea: boolean }) {
  const [query, setQuery] = useState<{ q?: string; status?: RequestStatus; page: number }>({
    page: 1,
  });
  const list = useRelationRequests(query);
  return (
    <div className="flex flex-col gap-3">
      <Toolbar
        placeholder="Cari proker atau deskripsi…"
        onSearch={(q) => setQuery({ ...query, q, page: 1 })}
      >
        <select
          aria-label="Filter status"
          className={cn(selectClass, 'w-auto')}
          value={query.status ?? ''}
          onChange={(e) =>
            setQuery({ ...query, status: (e.target.value || undefined) as RequestStatus, page: 1 })
          }
        >
          <option value="">Status: Semua</option>
          {(Object.keys(REQUEST_STATUS_LABEL) as RequestStatus[]).map((s) => (
            <option key={s} value={s}>
              {REQUEST_STATUS_LABEL[s]}
            </option>
          ))}
        </select>
      </Toolbar>
      <ListState
        error={list.error}
        empty={list.data?.data.length === 0}
        emptyText="Belum ada permintaan."
      />
      <ul className="flex flex-col gap-2">
        {list.data?.data.map((r) => (
          <RequestRow key={r.id} request={r} ea={ea} />
        ))}
      </ul>
      <Pager meta={list.data?.meta} onPage={(page) => setQuery({ ...query, page })} />
    </div>
  );
}

/** One request; also used on the proker page, where `ea` is false for the department. */
export function RequestRow({ request: r, ea }: { request: RelationRequest; ea: boolean }) {
  const move = useMoveRequest(r.id);
  // Only EA links a collaboration; anyone else would get a 403 for this list.
  const collaborations = useCollaborations({ page: 1, limit: 50 }, ea);
  const [response, setResponse] = useState('');
  const [collaborationId, setCollaborationId] = useState('');
  const next = REQUEST_NEXT[r.status];

  return (
    <Row>
      <p className="flex flex-wrap items-center justify-between gap-2 font-semibold">
        <span>
          {COLLABORATION_KIND_LABEL[r.need]} untuk{' '}
          <Link to={`/proker/${r.proker.id}`} className="text-primary hover:underline">
            {r.proker.name}
          </Link>{' '}
          <span className="font-normal text-muted-foreground">({r.proker.department.name})</span>
        </span>
        <StatusPill done={next.length === 0}>{REQUEST_STATUS_LABEL[r.status]}</StatusPill>
      </p>
      <p className="text-sm">{r.description}</p>
      <p className="text-sm text-muted-foreground">
        Diminta {r.requester.name} · dibutuhkan sebelum <b>{formatDay(r.deadline)}</b>
        {r.collaboration && <> · kerja sama: {r.collaboration.title}</>}
      </p>
      {r.response && <p className="text-sm">Catatan EA: {r.response}</p>}
      {ea && next.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Input
            aria-label="Catatan untuk peminta"
            placeholder="Catatan untuk peminta (opsional)"
            className="h-9 flex-[1_1_220px]"
            value={response}
            onChange={(e) => setResponse(e.target.value)}
          />
          <select
            aria-label="Tautkan kerja sama"
            className={cn(selectClass, 'w-auto')}
            value={collaborationId}
            onChange={(e) => setCollaborationId(e.target.value)}
          >
            <option value="">Tanpa kerja sama</option>
            {collaborations.data?.data.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
          {next.map((s) => (
            <Button
              key={s}
              variant={s === 'TIDAK_TERPENUHI' ? 'outline' : 'default'}
              disabled={move.isPending}
              onClick={() =>
                move.mutate({
                  status: s,
                  response: response.trim() || undefined,
                  collaborationId: collaborationId || undefined,
                })
              }
            >
              {REQUEST_STATUS_LABEL[s]}
            </Button>
          ))}
        </div>
      )}
      {move.isError && <ErrorText>{relationsErrorMessage(move.error)}</ErrorText>}
    </Row>
  );
}

function StatusPill({
  children,
  done,
  warn,
}: {
  children: ReactNode;
  done?: boolean;
  warn?: boolean;
}) {
  return (
    <span
      className={cn(
        'rounded-full px-2.5 py-0.5 text-xs font-semibold',
        warn
          ? 'bg-destructive/10 text-destructive'
          : done
            ? 'bg-muted text-muted-foreground'
            : 'bg-success/15 text-success',
      )}
    >
      {children}
    </span>
  );
}

/** US-21.3: collaborations, nearest end first; "Segera berakhir" filters the ones ending within 30 days. */
function CollaborationsTab({ ea }: { ea: boolean }) {
  const [query, setQuery] = useState<{
    q?: string;
    status?: CollaborationStatus;
    endingSoon?: boolean;
    page: number;
  }>({ page: 1 });
  const [editing, setEditing] = useState<Collaboration | 'new' | null>(null);
  const list = useCollaborations(query);
  return (
    <div className="flex flex-col gap-3">
      <Toolbar
        placeholder="Cari judul…"
        onSearch={(q) => setQuery({ ...query, q, page: 1 })}
        addLabel="Catat kerja sama"
        onAdd={ea && !editing ? () => setEditing('new') : undefined}
      >
        <select
          aria-label="Filter status"
          className={cn(selectClass, 'w-auto')}
          value={query.status ?? ''}
          onChange={(e) =>
            setQuery({
              ...query,
              status: (e.target.value || undefined) as CollaborationStatus,
              page: 1,
            })
          }
        >
          <option value="">Status: Semua</option>
          {(Object.keys(COLLABORATION_STATUS_LABEL) as CollaborationStatus[]).map((s) => (
            <option key={s} value={s}>
              {COLLABORATION_STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            checked={!!query.endingSoon}
            onChange={(e) =>
              setQuery({ ...query, endingSoon: e.target.checked || undefined, page: 1 })
            }
          />
          Segera berakhir
        </label>
      </Toolbar>
      {editing && (
        <CollaborationForm
          current={editing === 'new' ? undefined : editing}
          onDone={() => setEditing(null)}
        />
      )}
      <ListState
        error={list.error}
        empty={list.data?.data.length === 0}
        emptyText="Belum ada kerja sama."
      />
      <ul className="flex flex-col gap-2">
        {list.data?.data.map((c) => (
          <CollaborationRow key={c.id} c={c} ea={ea} onEdit={() => setEditing(c)} />
        ))}
      </ul>
      <Pager meta={list.data?.meta} onPage={(page) => setQuery({ ...query, page })} />
    </div>
  );
}

function CollaborationRow({
  c,
  ea,
  onEdit,
}: {
  c: Collaboration;
  ea: boolean;
  onEdit: () => void;
}) {
  const move = useMoveCollaboration(c.id);
  const upload = useUploadMou(c.id);
  const [tooBig, setTooBig] = useState(false);
  const next = COLLABORATION_NEXT[c.status];
  const counterpart = c.partner?.name ?? `${c.alumnus?.name} (alumni ${c.alumnus?.batchYear})`;

  return (
    <Row className={cn(c.endingSoon && 'border-destructive/40')}>
      <p className="flex flex-wrap items-center justify-between gap-2 font-semibold">
        <span>
          {c.title} <span className="font-normal text-muted-foreground">· {counterpart}</span>
        </span>
        <span className="flex gap-1">
          {c.endingSoon && <StatusPill warn>Segera berakhir</StatusPill>}
          <StatusPill done={next.length === 0}>{COLLABORATION_STATUS_LABEL[c.status]}</StatusPill>
        </span>
      </p>
      <p className="text-sm text-muted-foreground">
        {COLLABORATION_KIND_LABEL[c.kind]}
        {c.proker && <> · proker {c.proker.name}</>}
        {c.value != null && <> · {formatRupiah(c.value)}</>}
        {c.endDate && <> · berakhir {formatDay(c.endDate)}</>}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {c.mou && (
          <Button
            variant="outline"
            onClick={() =>
              void downloadEvidence(`/collaborations/${c.id}/mou`, c.mou?.originalName ?? 'mou.pdf')
            }
          >
            Unduh MoU
          </Button>
        )}
        {ea && (
          <>
            {next.map((s) => (
              <Button
                key={s}
                variant={s === 'BATAL' ? 'outline' : 'default'}
                disabled={move.isPending}
                onClick={() => move.mutate(s)}
              >
                {COLLABORATION_STATUS_LABEL[s]}
              </Button>
            ))}
            <Button variant="outline" onClick={onEdit}>
              Ubah
            </Button>
            <label className="cursor-pointer text-sm font-semibold text-primary hover:underline">
              {c.mou ? 'Ganti MoU (PDF)' : 'Unggah MoU (PDF)'}
              <input
                type="file"
                accept=".pdf"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  setTooBig(file.size > MAX_MOU_BYTES);
                  if (file.size <= MAX_MOU_BYTES) upload.mutate(file);
                }}
              />
            </label>
          </>
        )}
      </div>
      {tooBig && <ErrorText>File MoU lebih dari 10 MB.</ErrorText>}
      {(move.isError || upload.isError) && (
        <ErrorText>{relationsErrorMessage(move.error ?? upload.error)}</ErrorText>
      )}
    </Row>
  );
}

/** US-21.1 */
function PartnersTab({ ea }: { ea: boolean }) {
  const [query, setQuery] = useState<{ q?: string; page: number }>({ page: 1 });
  const [editing, setEditing] = useState<Partner | 'new' | null>(null);
  const list = usePartners(query);
  return (
    <div className="flex flex-col gap-3">
      <Toolbar
        placeholder="Cari nama mitra…"
        onSearch={(q) => setQuery({ q, page: 1 })}
        addLabel="Tambah mitra"
        onAdd={ea && !editing ? () => setEditing('new') : undefined}
      />
      {editing && (
        <PartnerForm
          current={editing === 'new' ? undefined : editing}
          onDone={() => setEditing(null)}
        />
      )}
      <ListState
        error={list.error}
        empty={list.data?.data.length === 0}
        emptyText="Belum ada mitra."
      />
      <ul className="grid gap-2 sm:grid-cols-2">
        {list.data?.data.map((p) => (
          <Row key={p.id}>
            <p className="flex items-start justify-between gap-2 font-semibold">
              {p.name}
              <span className="text-xs font-normal text-muted-foreground">
                {PARTNER_KIND_LABEL[p.kind]}
              </span>
            </p>
            <p className="text-sm">Kontak: {p.contactPerson}</p>
            {p.notes && <p className="text-sm text-muted-foreground">{p.notes}</p>}
            {ea && (
              <Button variant="outline" className="mt-2 self-start" onClick={() => setEditing(p)}>
                Ubah
              </Button>
            )}
          </Row>
        ))}
      </ul>
      <Pager meta={list.data?.meta} onPage={(page) => setQuery({ ...query, page })} />
    </div>
  );
}

/** US-21.2: the contact shows only when the alumnus agreed to be contacted. */
function AlumniTab({ ea }: { ea: boolean }) {
  const [query, setQuery] = useState<{ q?: string; batchYear?: number; page: number }>({ page: 1 });
  const [editing, setEditing] = useState<Alumnus | 'new' | null>(null);
  const list = useAlumni(query);
  return (
    <div className="flex flex-col gap-3">
      <Toolbar
        placeholder="Cari nama, perusahaan, bidang…"
        onSearch={(q) => setQuery({ ...query, q, page: 1 })}
        addLabel="Tambah alumni"
        onAdd={ea && !editing ? () => setEditing('new') : undefined}
      >
        <Input
          type="number"
          aria-label="Angkatan"
          placeholder="Angkatan"
          className="h-9 w-32"
          onChange={(e) =>
            setQuery({
              ...query,
              batchYear: e.target.value ? Number(e.target.value) : undefined,
              page: 1,
            })
          }
        />
      </Toolbar>
      {editing && (
        <AlumnusForm
          current={editing === 'new' ? undefined : editing}
          onDone={() => setEditing(null)}
        />
      )}
      <ListState
        error={list.error}
        empty={list.data?.data.length === 0}
        emptyText="Belum ada alumni."
      />
      <ul className="grid gap-2 sm:grid-cols-2">
        {list.data?.data.map((a) => (
          <Row key={a.id}>
            <p className="font-semibold">
              {a.name}{' '}
              <span className="font-normal text-muted-foreground">· angkatan {a.batchYear}</span>
            </p>
            <p className="text-sm">
              {[a.position, a.company].filter(Boolean).join(' di ') || 'Pekerjaan belum diisi'}
              {a.field && <span className="text-muted-foreground"> · {a.field}</span>}
            </p>
            <p className="text-sm text-muted-foreground">
              {a.consentToContact ? `Kontak: ${a.contact ?? '-'}` : 'Tidak bersedia dihubungi'}
            </p>
            {ea && (
              <Button variant="outline" className="mt-2 self-start" onClick={() => setEditing(a)}>
                Ubah
              </Button>
            )}
          </Row>
        ))}
      </ul>
      <Pager meta={list.data?.meta} onPage={(page) => setQuery({ ...query, page })} />
    </div>
  );
}
