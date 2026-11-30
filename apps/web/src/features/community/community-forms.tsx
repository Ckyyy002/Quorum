import { zodResolver } from '@hookform/resolvers/zod';
import { ImageIcon } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FormField } from '@/features/auth/form-field';
import { ErrorText, selectClass } from '@/features/org/org-forms';
import { dateTimeInput, fromDateTimeInput } from '@/features/proker/labels';
import {
  communityErrorMessage,
  IMAGE_ACCEPT,
  KIND_LABEL,
  MAX_IMAGE_BYTES,
  useSaveCommunity,
  useSaveEvent,
  type Community,
  type CommunityEvent,
  type CommunityKind,
} from './community-api';

/** A picked image plus its 2 MB check, shared by the logo and poster fields. */
function ImageField(props: {
  id: string;
  label: string;
  current: { originalName: string } | null | undefined;
  file: File | null;
  onFile: (f: File | null) => void;
}) {
  const tooBig = !!props.file && props.file.size > MAX_IMAGE_BYTES;
  return (
    <FormField
      id={props.id}
      label={props.label}
      error={tooBig ? 'Gambar lebih dari 2 MB' : undefined}
      hint={
        props.current && !props.file
          ? `Sudah ada: ${props.current.originalName} (pilih gambar baru untuk mengganti)`
          : 'JPG, PNG, WebP · maks 2 MB'
      }
    >
      <label
        htmlFor={props.id}
        className="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-dashed border-border bg-card px-3 text-sm hover:bg-accent"
      >
        <ImageIcon className="size-4 text-muted-foreground" aria-hidden="true" />
        <span className="truncate">{props.file ? props.file.name : 'Pilih gambar…'}</span>
      </label>
      <input
        id={props.id}
        type="file"
        accept={IMAGE_ACCEPT}
        className="sr-only"
        onChange={(e) => props.onFile(e.target.files?.[0] ?? null)}
      />
    </FormField>
  );
}

// The API checks the same rules (CreateCommunityDto); this only answers sooner.
const communitySchema = z.object({
  name: z.string().trim().min(3, 'Nama minimal 3 karakter').max(100),
  kind: z.enum(Object.keys(KIND_LABEL) as [CommunityKind, ...CommunityKind[]]),
  description: z.string().trim().min(10, 'Deskripsi minimal 10 karakter').max(2000),
  contactPerson: z.string().trim().min(3, 'Narahubung wajib diisi').max(150),
});
type CommunityValues = z.infer<typeof communitySchema>;

/** US-18.1: add or edit a community (STI only; the API checks again). */
export function CommunityForm(props: { current?: Community; onDone: () => void }) {
  const save = useSaveCommunity(props.current?.id);
  const [logo, setLogo] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const c = props.current;
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<CommunityValues>({
    resolver: zodResolver(communitySchema),
    defaultValues: {
      name: c?.name ?? '',
      kind: c?.kind ?? 'OLAHRAGA',
      description: c?.description ?? '',
      contactPerson: c?.contactPerson ?? '',
    },
  });

  return (
    <form
      noValidate
      className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5"
      onSubmit={(e) =>
        void handleSubmit(async (values) => {
          if (logo && logo.size > MAX_IMAGE_BYTES) return;
          setError(null);
          try {
            await save.mutateAsync({ ...values, logo: logo ?? undefined });
            props.onDone();
          } catch (err) {
            setError(communityErrorMessage(err));
          }
        })(e)
      }
    >
      <h2 className="text-lg font-bold">{c ? 'Ubah komunitas' : 'Tambah komunitas'}</h2>
      <ErrorText>{error}</ErrorText>
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField id="community-name" label="Nama" error={errors.name?.message}>
          <Input id="community-name" aria-invalid={!!errors.name} {...register('name')} />
        </FormField>
        <FormField id="community-kind" label="Jenis">
          <select id="community-kind" className={selectClass} {...register('kind')}>
            {(Object.keys(KIND_LABEL) as CommunityKind[]).map((k) => (
              <option key={k} value={k}>
                {KIND_LABEL[k]}
              </option>
            ))}
          </select>
        </FormField>
      </div>
      <FormField id="community-description" label="Deskripsi" error={errors.description?.message}>
        <textarea
          id="community-description"
          rows={3}
          aria-invalid={!!errors.description}
          className={selectClass + ' h-auto py-2'}
          {...register('description')}
        />
      </FormField>
      <FormField
        id="community-contact"
        label="Narahubung"
        hint="Nama dan kontak, mis. Budi (0812-3456-7890)"
        error={errors.contactPerson?.message}
      >
        <Input
          id="community-contact"
          aria-invalid={!!errors.contactPerson}
          {...register('contactPerson')}
        />
      </FormField>
      <ImageField
        id="community-logo"
        label="Logo (opsional)"
        current={c?.logo}
        file={logo}
        onFile={setLogo}
      />
      <div className="flex gap-2">
        <Button type="submit" disabled={isSubmitting}>
          Simpan
        </Button>
        <Button type="button" variant="outline" onClick={props.onDone}>
          Batal
        </Button>
      </div>
    </form>
  );
}

// The API checks the same rules (CreateCommunityEventDto + scheduleProblem); this only answers sooner.
const eventSchema = z
  .object({
    title: z.string().trim().min(3, 'Judul minimal 3 karakter').max(150),
    description: z.string().trim().min(10, 'Deskripsi minimal 10 karakter').max(2000),
    startsAt: z.string().min(1, 'Pilih waktu mulai'),
    endsAt: z.string().min(1, 'Pilih waktu selesai'),
    place: z.string().trim().min(3, 'Tempat wajib diisi').max(150),
    signupLink: z.union([z.url('Masukkan link lengkap (https://…)').max(500), z.literal('')]),
  })
  .refine((v) => v.endsAt > v.startsAt, {
    path: ['endsAt'],
    message: 'Selesai harus setelah mulai',
  });
type EventValues = z.infer<typeof eventSchema>;

/** US-18.2: post an event for a community, or edit one (STI only). Times are entered in WIB. */
export function EventForm(props: {
  communityId?: string;
  current?: CommunityEvent;
  onDone: () => void;
}) {
  const e = props.current;
  const save = useSaveEvent(e ? { eventId: e.id } : { communityId: props.communityId ?? '' });
  const [poster, setPoster] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<EventValues>({
    resolver: zodResolver(eventSchema),
    defaultValues: {
      title: e?.title ?? '',
      description: e?.description ?? '',
      startsAt: e ? dateTimeInput(e.startsAt) : '',
      endsAt: e ? dateTimeInput(e.endsAt) : '',
      place: e?.place ?? '',
      signupLink: e?.signupLink ?? '',
    },
  });

  return (
    <form
      noValidate
      className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5"
      onSubmit={(ev) =>
        void handleSubmit(async (values) => {
          if (poster && poster.size > MAX_IMAGE_BYTES) return;
          setError(null);
          try {
            await save.mutateAsync({
              ...values,
              startsAt: fromDateTimeInput(values.startsAt),
              endsAt: fromDateTimeInput(values.endsAt),
              poster: poster ?? undefined,
            });
            props.onDone();
          } catch (err) {
            setError(communityErrorMessage(err));
          }
        })(ev)
      }
    >
      <h2 className="text-lg font-bold">{e ? 'Ubah acara' : 'Tambah acara'}</h2>
      <ErrorText>{error}</ErrorText>
      <FormField id="event-title" label="Judul" error={errors.title?.message}>
        <Input id="event-title" aria-invalid={!!errors.title} {...register('title')} />
      </FormField>
      <FormField id="event-description" label="Deskripsi" error={errors.description?.message}>
        <textarea
          id="event-description"
          rows={3}
          aria-invalid={!!errors.description}
          className={selectClass + ' h-auto py-2'}
          {...register('description')}
        />
      </FormField>
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField id="event-start" label="Mulai (WIB)" error={errors.startsAt?.message}>
          <Input
            id="event-start"
            type="datetime-local"
            aria-invalid={!!errors.startsAt}
            {...register('startsAt')}
          />
        </FormField>
        <FormField id="event-end" label="Selesai (WIB)" error={errors.endsAt?.message}>
          <Input
            id="event-end"
            type="datetime-local"
            aria-invalid={!!errors.endsAt}
            {...register('endsAt')}
          />
        </FormField>
        <FormField id="event-place" label="Tempat" error={errors.place?.message}>
          <Input id="event-place" aria-invalid={!!errors.place} {...register('place')} />
        </FormField>
        <FormField
          id="event-signup"
          label="Link pendaftaran (opsional)"
          error={errors.signupLink?.message}
        >
          <Input
            id="event-signup"
            type="url"
            placeholder="https://"
            aria-invalid={!!errors.signupLink}
            {...register('signupLink')}
          />
        </FormField>
      </div>
      <ImageField
        id="event-poster"
        label="Poster (opsional)"
        current={e?.poster}
        file={poster}
        onFile={setPoster}
      />
      <div className="flex gap-2">
        <Button type="submit" disabled={isSubmitting}>
          Simpan
        </Button>
        <Button type="button" variant="outline" onClick={props.onDone}>
          Batal
        </Button>
      </div>
    </form>
  );
}
