import { ArrowLeft, ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { Button, buttonVariants } from '@/components/ui/button';
import { useAuth } from '@/features/auth/auth-context';
import { ErrorText } from '@/features/org/org-forms';
import { formatDay, formatRupiah } from '@/features/proker/labels';
import {
  CATEGORY_LABEL,
  competitionErrorMessage,
  isRt,
  LEVEL_LABEL,
  useArchiveCompetition,
  useCompetition,
  usePosterUrl,
  type Competition,
} from './competition-api';
import { CompetitionForm } from './competition-form';
import { CompetitionStatusBadge } from './competitions-page';

/** US-17.1–17.3: one competition with its poster; RT edits or archives it here. */
export function CompetitionPage() {
  const { id = '' } = useParams();
  const { state } = useAuth();
  const competition = useCompetition(id);
  const [editing, setEditing] = useState(false);
  if (state.status !== 'authenticated') return null;
  const c = competition.data;

  return (
    <section className="flex flex-col gap-5">
      <Link to="/lomba" className="flex items-center gap-1 text-sm text-muted-foreground">
        <ArrowLeft className="size-4" aria-hidden="true" /> Semua lomba
      </Link>
      {competition.isError && <ErrorText>{competitionErrorMessage(competition.error)}</ErrorText>}
      {c &&
        (editing ? (
          <CompetitionForm current={c} onDone={() => setEditing(false)} />
        ) : (
          <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_280px]">
            <div className="flex flex-col gap-3">
              <h1 className="flex flex-wrap items-center gap-3 text-3xl font-bold tracking-tight">
                {c.name} <CompetitionStatusBadge c={c} />
              </h1>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                <dt className="text-muted-foreground">Penyelenggara</dt>
                <dd>{c.organizer}</dd>
                <dt className="text-muted-foreground">Kategori</dt>
                <dd>{CATEGORY_LABEL[c.category]}</dd>
                <dt className="text-muted-foreground">Tingkat</dt>
                <dd>{LEVEL_LABEL[c.level]}</dd>
                <dt className="text-muted-foreground">Batas pendaftaran</dt>
                <dd>{formatDay(c.registrationDeadline)}</dd>
                <dt className="text-muted-foreground">Biaya</dt>
                <dd>{c.fee === 0 ? 'Gratis' : formatRupiah(c.fee)}</dd>
              </dl>
              <div>
                <a
                  href={c.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonVariants({ variant: 'outline', size: 'sm' })}
                >
                  <ExternalLink className="size-4" aria-hidden="true" /> Halaman resmi
                </a>
              </div>
              {isRt(state.user) && <RtActions c={c} onEdit={() => setEditing(true)} />}
            </div>
            <Poster c={c} />
          </div>
        ))}
    </section>
  );
}

function Poster({ c }: { c: Competition }) {
  const url = usePosterUrl(c.id, c.poster?.id);
  if (!c.poster) return null;
  return url ? (
    <img src={url} alt={`Poster ${c.name}`} className="w-full rounded-xl border border-border" />
  ) : (
    <div className="aspect-[3/4] w-full animate-pulse rounded-xl bg-muted" />
  );
}

function RtActions({ c, onEdit }: { c: Competition; onEdit: () => void }) {
  const archive = useArchiveCompetition(c.id);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-2 border-t border-border pt-4">
      <ErrorText>{error}</ErrorText>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={onEdit}>
          Ubah
        </Button>
        {!c.archivedAt &&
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
                    .catch((e: unknown) => setError(competitionErrorMessage(e)))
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
