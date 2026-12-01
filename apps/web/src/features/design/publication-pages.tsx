import { zodResolver } from '@hookform/resolvers/zod';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/features/auth/auth-context';
import type { Me } from '@/features/auth/auth-api';
import { FormField } from '@/features/auth/form-field';
import { ErrorText, selectClass } from '@/features/org/org-forms';
import {
  dateTimeInput,
  formatDateTime,
  formatDay,
  fromDateTimeInput,
} from '@/features/proker/labels';
import { cn } from '@/lib/utils';
import type { DesignRequest } from './design-api';
import {
  isSocialMedia,
  PLATFORM_LABEL,
  PUBLICATION_STATUS_LABEL,
  publicationErrorMessage,
  seesPublications,
  useCancelPublication,
  useDesignPublications,
  useEngagement,
  useMarkPosted,
  usePublicationCalendar,
  usePublish,
  useReschedule,
  type Publication,
  type SocialPlatform,
} from './publication-api';

const PLATFORMS = Object.keys(PLATFORM_LABEL) as SocialPlatform[];
const DAY_MS = 86_400_000;
const wibYmd = (d: Date) => d.toLocaleDateString('sv-SE', { timeZone: 'Asia/Jakarta' });

/** US-23.3 on the design page: its posts, and a request form for the requester once the design is approved. */
export function PublicationSection({ r, me }: { r: DesignRequest; me: Me }) {
  const list = useDesignPublications(r.id);
  const [asking, setAsking] = useState(false);
  const mine = r.requester.id === me.id;
  if (r.status !== 'DONE') return null;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-bold">Publikasi ke Biro Sosial Media</h2>
        {mine && !asking && (
          <Button variant="outline" onClick={() => setAsking(true)}>
            Ajukan publikasi
          </Button>
        )}
      </div>
      {asking && <PublishForm designId={r.id} onDone={() => setAsking(false)} />}
      {list.isError && <ErrorText>{publicationErrorMessage(list.error)}</ErrorText>}
      {list.data?.length === 0 && (
        <p className="text-sm text-muted-foreground">Belum ada permintaan publikasi.</p>
      )}
      <ul className="flex flex-col gap-2">
        {list.data?.map((p) => (
          <PublicationRow key={p.id} p={p} me={me} />
        ))}
      </ul>
    </div>
  );
}

// Same rules as CreatePublicationDto + publishProblem (future schedule).
const publishSchema = z.object({
  platform: z.enum(PLATFORMS as [SocialPlatform, ...SocialPlatform[]]),
  caption: z.string().trim().min(5, 'Caption minimal 5 karakter').max(2200),
  scheduledAt: z
    .string()
    .min(1, 'Jadwal wajib diisi')
    .refine((v) => new Date(fromDateTimeInput(v)) > new Date(), 'Jadwal harus di masa depan'),
});

function PublishForm({ designId, onDone }: { designId: string; onDone: () => void }) {
  const publish = usePublish(designId);
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm({
    resolver: zodResolver(publishSchema),
    defaultValues: { platform: 'INSTAGRAM' as SocialPlatform, caption: '', scheduledAt: '' },
  });
  const errors = formState.errors;
  return (
    <form
      noValidate
      className="grid gap-3 rounded-xl border border-border bg-card p-5 sm:grid-cols-2"
      onSubmit={(e) =>
        void handleSubmit(async (v) => {
          setError(null);
          try {
            await publish.mutateAsync({ ...v, scheduledAt: fromDateTimeInput(v.scheduledAt) });
            onDone();
          } catch (err) {
            setError(publicationErrorMessage(err));
          }
        })(e)
      }
    >
      <div className="sm:col-span-2">
        <ErrorText>{error}</ErrorText>
      </div>
      <FormField id="pub-platform" label="Platform">
        <select id="pub-platform" className={selectClass} {...register('platform')}>
          {PLATFORMS.map((p) => (
            <option key={p} value={p}>
              {PLATFORM_LABEL[p]}
            </option>
          ))}
        </select>
      </FormField>
      <FormField id="pub-at" label="Jadwal (WIB)" error={errors.scheduledAt?.message}>
        <Input id="pub-at" type="datetime-local" {...register('scheduledAt')} />
      </FormField>
      <div className="sm:col-span-2">
        <FormField id="pub-caption" label="Caption" error={errors.caption?.message}>
          <textarea
            id="pub-caption"
            rows={3}
            className="w-full rounded-lg border border-input bg-card px-3 py-2 text-sm"
            {...register('caption')}
          />
        </FormField>
      </div>
      <div className="flex gap-2 sm:col-span-2">
        <Button type="submit" disabled={formState.isSubmitting}>
          Ajukan
        </Button>
        <Button type="button" variant="outline" onClick={onDone}>
          Batal
        </Button>
      </div>
    </form>
  );
}

/** One post: its state, plus the actions this viewer may take (the API checks them again). */
function PublicationRow({ p, me, showDesign }: { p: Publication; me: Me; showDesign?: boolean }) {
  const sosmed = isSocialMedia(me);
  const waiting = p.status === 'SCHEDULED';
  return (
    <li className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold">
          {PLATFORM_LABEL[p.platform]}
        </span>
        <span className="font-semibold">{formatDateTime(p.scheduledAt)}</span>
        <span
          className={cn(
            'text-xs',
            p.status === 'POSTED' ? 'text-success' : 'text-muted-foreground',
          )}
        >
          {PUBLICATION_STATUS_LABEL[p.status]}
        </span>
        {showDesign && (
          <Link
            to={`/desain/${p.designRequest.id}`}
            className="font-semibold text-primary hover:underline"
          >
            {p.designRequest.proker.name}
          </Link>
        )}
      </div>
      <p className="whitespace-pre-line">{p.caption}</p>
      {p.postLink && (
        <a
          href={p.postLink}
          target="_blank"
          rel="noreferrer"
          className="font-semibold text-primary hover:underline"
        >
          Lihat postingan
        </a>
      )}
      {p.reach !== null && (
        <p className="text-muted-foreground">
          Reach {p.reach} · Suka {p.likes} · Komentar {p.comments}
        </p>
      )}
      {waiting && sosmed && <WaitingActions p={p} />}
      {waiting && !sosmed && p.requester.id === me.id && <CancelButton id={p.id} />}
      {p.status === 'POSTED' && sosmed && <EngagementForm p={p} />}
    </li>
  );
}

function CancelButton({ id }: { id: string }) {
  const cancel = useCancelPublication();
  return (
    <div>
      <Button
        size="sm"
        variant="outline"
        disabled={cancel.isPending}
        onClick={() => cancel.mutate(id)}
      >
        Batalkan
      </Button>
      {cancel.isError && <ErrorText>{publicationErrorMessage(cancel.error)}</ErrorText>}
    </div>
  );
}

/** US-23.4: Biro Sosial Media reschedules, marks the post as published with its link, or cancels it. */
function WaitingActions({ p }: { p: Publication }) {
  const reschedule = useReschedule();
  const posted = useMarkPosted();
  const [at, setAt] = useState(dateTimeInput(p.scheduledAt));
  const [link, setLink] = useState('');
  const error = reschedule.error ?? posted.error;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label="Jadwal baru (WIB)"
          type="datetime-local"
          className="h-9 w-auto"
          value={at}
          onChange={(e) => setAt(e.target.value)}
        />
        <Button
          size="sm"
          variant="outline"
          disabled={reschedule.isPending || !at}
          onClick={() => reschedule.mutate({ id: p.id, scheduledAt: fromDateTimeInput(at) })}
        >
          Ubah jadwal
        </Button>
        <CancelButton id={p.id} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label="Link postingan"
          placeholder="https://…"
          className="h-9 flex-[1_1_220px]"
          value={link}
          onChange={(e) => setLink(e.target.value)}
        />
        <Button
          size="sm"
          disabled={posted.isPending || !link.trim()}
          onClick={() => posted.mutate({ id: p.id, postLink: link.trim() })}
        >
          Tandai tayang
        </Button>
      </div>
      {error && <ErrorText>{publicationErrorMessage(error)}</ErrorText>}
    </div>
  );
}

/** US-23.4: engagement for the publication-product evaluation; updated as the numbers grow. */
function EngagementForm({ p }: { p: Publication }) {
  const save = useEngagement();
  const [numbers, setNumbers] = useState({
    reach: String(p.reach ?? ''),
    likes: String(p.likes ?? ''),
    comments: String(p.comments ?? ''),
  });
  const fields = [
    ['reach', 'Reach'],
    ['likes', 'Suka'],
    ['comments', 'Komentar'],
  ] as const;
  const valid = fields.every(([k]) => /^\d+$/.test(numbers[k]));
  return (
    <div className="flex flex-wrap items-center gap-2">
      {fields.map(([key, label]) => (
        <Input
          key={key}
          aria-label={label}
          placeholder={label}
          type="number"
          min={0}
          className="h-9 w-28"
          value={numbers[key]}
          onChange={(e) => setNumbers({ ...numbers, [key]: e.target.value })}
        />
      ))}
      <Button
        size="sm"
        disabled={save.isPending || !valid}
        onClick={() =>
          save.mutate({
            id: p.id,
            reach: Number(numbers.reach),
            likes: Number(numbers.likes),
            comments: Number(numbers.comments),
          })
        }
      >
        Simpan engagement
      </Button>
      {save.isError && <ErrorText>{publicationErrorMessage(save.error)}</ErrorText>}
    </div>
  );
}

/** US-23.4: the social media schedule, four weeks at a time, grouped by WIB day, filterable by platform. */
export function PublicationsPage() {
  const { state } = useAuth();
  const me = state.status === 'authenticated' ? state.user : null;
  const [start, setStart] = useState(() => wibYmd(new Date()));
  const [platform, setPlatform] = useState<SocialPlatform | ''>('');
  const to = wibYmd(new Date(new Date(`${start}T00:00:00+07:00`).getTime() + 27 * DAY_MS));
  const allowed = !!me && seesPublications(me);
  const list = usePublicationCalendar({ from: start, to, ...(platform && { platform }) }, allowed);
  const shift = (days: number) =>
    setStart(wibYmd(new Date(new Date(`${start}T00:00:00+07:00`).getTime() + days * DAY_MS)));

  if (!me) return null;
  if (!allowed) {
    return <ErrorText>Jadwal publikasi hanya untuk fungsionaris CMI dan BPH.</ErrorText>;
  }
  const days = new Map<string, Publication[]>();
  for (const p of list.data ?? []) {
    const day = wibYmd(new Date(p.scheduledAt));
    days.set(day, [...(days.get(day) ?? []), p]);
  }

  return (
    <section className="flex flex-col gap-5">
      <h1 className="text-3xl font-bold tracking-tight">Jadwal publikasi</h1>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          aria-label="4 minggu sebelumnya"
          onClick={() => shift(-28)}
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
        </Button>
        <span className="text-sm font-semibold">
          {formatDay(start)} – {formatDay(to)}
        </span>
        <Button
          size="sm"
          variant="outline"
          aria-label="4 minggu berikutnya"
          onClick={() => shift(28)}
        >
          <ChevronRight className="size-4" aria-hidden="true" />
        </Button>
        <select
          aria-label="Platform"
          className={cn(selectClass, 'w-auto')}
          value={platform}
          onChange={(e) => setPlatform(e.target.value as SocialPlatform | '')}
        >
          <option value="">Semua platform</option>
          {PLATFORMS.map((p) => (
            <option key={p} value={p}>
              {PLATFORM_LABEL[p]}
            </option>
          ))}
        </select>
      </div>
      {list.isError && <ErrorText>{publicationErrorMessage(list.error)}</ErrorText>}
      {list.data?.length === 0 && (
        <p className="text-sm text-muted-foreground">Tidak ada publikasi di rentang ini.</p>
      )}
      {[...days].map(([day, posts]) => (
        <div key={day} className="flex flex-col gap-2">
          <h2 className="font-bold">{formatDay(`${day}T00:00:00+07:00`)}</h2>
          <ul className="flex flex-col gap-2">
            {posts.map((p) => (
              <PublicationRow key={p.id} p={p} me={me} showDesign />
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
