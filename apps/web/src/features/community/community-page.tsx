import { ArrowLeft, ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { Button, buttonVariants } from '@/components/ui/button';
import { useAuth } from '@/features/auth/auth-context';
import { ErrorText } from '@/features/org/org-forms';
import { formatDateTime } from '@/features/proker/labels';
import { EventList } from './communities-page';
import {
  communityErrorMessage,
  isSti,
  KIND_LABEL,
  useArchiveCommunity,
  useCommunity,
  useCommunityEvent,
  useImageUrl,
  type Community,
} from './community-api';
import { CommunityForm, EventForm } from './community-forms';

type Editing = 'community' | 'event' | null;

/** US-18.1, 18.3: one community, its upcoming events, and STI's actions. */
export function CommunityPage() {
  const { id = '' } = useParams();
  const { state } = useAuth();
  const community = useCommunity(id);
  const [editing, setEditing] = useState<Editing>(null);
  const [page, setPage] = useState(1);
  if (state.status !== 'authenticated') return null;
  const c = community.data;
  const sti = isSti(state.user);

  return (
    <section className="flex flex-col gap-5">
      <Link to="/komunitas" className="flex items-center gap-1 text-sm text-muted-foreground">
        <ArrowLeft className="size-4" aria-hidden="true" /> Komunitas
      </Link>
      {community.isError && <ErrorText>{communityErrorMessage(community.error)}</ErrorText>}
      {c && editing === 'community' && (
        <CommunityForm current={c} onDone={() => setEditing(null)} />
      )}
      {c && editing !== 'community' && (
        <div className="flex flex-wrap items-start gap-5">
          <Logo c={c} />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <h1 className="text-3xl font-bold tracking-tight">
              {c.name}
              {c.archivedAt && (
                <span className="ml-3 rounded-full bg-muted px-2.5 py-0.5 align-middle text-xs font-semibold text-muted-foreground">
                  Diarsipkan
                </span>
              )}
            </h1>
            <p className="text-sm text-muted-foreground">
              {KIND_LABEL[c.kind]} · Narahubung: {c.contactPerson}
            </p>
            <p className="whitespace-pre-line">{c.description}</p>
            {sti && (
              <StiActions
                c={c}
                onEdit={() => setEditing('community')}
                onAddEvent={() => setEditing('event')}
              />
            )}
          </div>
        </div>
      )}
      {c && editing === 'event' && <EventForm communityId={c.id} onDone={() => setEditing(null)} />}
      {c && (
        <div className="flex flex-col gap-3">
          <h2 className="text-xl font-bold">Acara mendatang</h2>
          <EventList query={{ communityId: c.id, page }} onPage={setPage} />
        </div>
      )}
    </section>
  );
}

function Logo({ c }: { c: Community }) {
  const url = useImageUrl(`/communities/${c.id}/logo`, c.logo?.id);
  if (!c.logo) return null;
  return url ? (
    <img
      src={url}
      alt={`Logo ${c.name}`}
      className="size-24 rounded-xl border border-border object-cover"
    />
  ) : (
    <div className="size-24 animate-pulse rounded-xl bg-muted" />
  );
}

function StiActions(props: { c: Community; onEdit: () => void; onAddEvent: () => void }) {
  const archive = useArchiveCommunity(props.c.id);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const archived = !!props.c.archivedAt;

  return (
    <div className="flex flex-col gap-2 pt-2">
      <ErrorText>{error}</ErrorText>
      <div className="flex flex-wrap gap-2">
        {!archived && (
          <Button size="sm" onClick={props.onAddEvent}>
            Tambah acara
          </Button>
        )}
        <Button size="sm" variant="outline" onClick={props.onEdit}>
          Ubah
        </Button>
        {!archived &&
          (confirming ? (
            <>
              <Button
                size="sm"
                variant="destructive"
                disabled={archive.isPending}
                onClick={() =>
                  void archive
                    .mutateAsync()
                    .then(() => setConfirming(false))
                    .catch((e: unknown) => setError(communityErrorMessage(e)))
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
          ))}
      </div>
    </div>
  );
}

/** US-18.2, 18.3: one event with its poster and sign-up link; STI edits it here. */
export function CommunityEventPage() {
  const { id = '' } = useParams();
  const { state } = useAuth();
  const event = useCommunityEvent(id);
  const [editing, setEditing] = useState(false);
  const e = event.data;
  const posterUrl = useImageUrl(`/community-events/${id}/poster`, e?.poster?.id);
  if (state.status !== 'authenticated') return null;

  return (
    <section className="flex flex-col gap-5">
      <Link
        to={e ? `/komunitas/${e.community.id}` : '/komunitas'}
        className="flex items-center gap-1 text-sm text-muted-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden="true" /> {e?.community.name ?? 'Komunitas'}
      </Link>
      {event.isError && <ErrorText>{communityErrorMessage(event.error)}</ErrorText>}
      {e &&
        (editing ? (
          <EventForm current={e} onDone={() => setEditing(false)} />
        ) : (
          <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_280px]">
            <div className="flex flex-col gap-3">
              <h1 className="flex flex-wrap items-center gap-3 text-3xl font-bold tracking-tight">
                {e.title}
                {e.phase === 'PAST' && (
                  <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-muted-foreground">
                    Selesai
                  </span>
                )}
              </h1>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                <dt className="text-muted-foreground">Komunitas</dt>
                <dd>{e.community.name}</dd>
                <dt className="text-muted-foreground">Mulai</dt>
                <dd>{formatDateTime(e.startsAt)} WIB</dd>
                <dt className="text-muted-foreground">Selesai</dt>
                <dd>{formatDateTime(e.endsAt)} WIB</dd>
                <dt className="text-muted-foreground">Tempat</dt>
                <dd>{e.place}</dd>
              </dl>
              <p className="whitespace-pre-line">{e.description}</p>
              <div className="flex flex-wrap gap-2">
                {e.signupLink && e.phase === 'UPCOMING' && (
                  <a
                    href={e.signupLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={buttonVariants({ size: 'sm' })}
                  >
                    <ExternalLink className="size-4" aria-hidden="true" /> Daftar
                  </a>
                )}
                {isSti(state.user) && (
                  <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
                    Ubah
                  </Button>
                )}
              </div>
            </div>
            {e.poster &&
              (posterUrl ? (
                <img
                  src={posterUrl}
                  alt={`Poster ${e.title}`}
                  className="w-full rounded-xl border border-border"
                />
              ) : (
                <div className="aspect-[3/4] w-full animate-pulse rounded-xl bg-muted" />
              ))}
          </div>
        ))}
    </section>
  );
}
