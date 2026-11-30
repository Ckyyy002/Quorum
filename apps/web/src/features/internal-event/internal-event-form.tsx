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
  AUDIENCE_LABEL,
  internalEventErrorMessage,
  useSaveInternalEvent,
  type EventAudience,
  type InternalEvent,
} from './internal-event-api';

const MAX_POSTER_BYTES = 2 * 1024 * 1024;

// The API checks the same rules (CreateInternalEventDto + scheduleProblem); this only answers sooner.
const schema = z
  .object({
    name: z.string().trim().min(3, 'Nama minimal 3 karakter').max(150),
    description: z.string().trim().min(10, 'Deskripsi minimal 10 karakter').max(3000),
    startsAt: z.string().min(1, 'Pilih waktu mulai'),
    endsAt: z.string().min(1, 'Pilih waktu selesai'),
    registrationDeadline: z.string().min(1, 'Pilih batas pendaftaran'),
    place: z.string().trim().min(3, 'Tempat wajib diisi').max(150),
    audience: z.enum(Object.keys(AUDIENCE_LABEL) as [EventAudience, ...EventAudience[]]),
    quota: z.union([z.literal(''), z.string().regex(/^[1-9]\d*$/, 'Kuota bilangan bulat ≥ 1')]),
  })
  .refine((v) => v.endsAt > v.startsAt, {
    path: ['endsAt'],
    message: 'Selesai harus setelah mulai',
  })
  .refine((v) => v.registrationDeadline <= v.startsAt, {
    path: ['registrationDeadline'],
    message: 'Pendaftaran harus ditutup sebelum acara mulai',
  });
type Values = z.infer<typeof schema>;

/** US-20.1: draft or edit an IA event. Times are entered in WIB. */
export function InternalEventForm(props: { current?: InternalEvent; onDone: () => void }) {
  const e = props.current;
  const save = useSaveInternalEvent(e?.id);
  const [poster, setPoster] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: e?.name ?? '',
      description: e?.description ?? '',
      startsAt: e ? dateTimeInput(e.startsAt) : '',
      endsAt: e ? dateTimeInput(e.endsAt) : '',
      registrationDeadline: e ? dateTimeInput(e.registrationDeadline) : '',
      place: e?.place ?? '',
      audience: e?.audience ?? 'FUNGSIONARIS_DAN_MAHASISWA',
      quota: e?.quota ? String(e.quota) : '',
    },
  });
  const tooBig = !!poster && poster.size > MAX_POSTER_BYTES;

  return (
    <form
      noValidate
      className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5"
      onSubmit={(ev) =>
        void handleSubmit(async (v) => {
          if (tooBig) return;
          setError(null);
          try {
            await save.mutateAsync({
              ...v,
              startsAt: fromDateTimeInput(v.startsAt),
              endsAt: fromDateTimeInput(v.endsAt),
              registrationDeadline: fromDateTimeInput(v.registrationDeadline),
              poster: poster ?? undefined,
            });
            props.onDone();
          } catch (err) {
            setError(internalEventErrorMessage(err));
          }
        })(ev)
      }
    >
      <h2 className="text-lg font-bold">{e ? 'Ubah acara' : 'Buat acara (draf)'}</h2>
      <ErrorText>{error}</ErrorText>
      <FormField id="ie-name" label="Nama acara" error={errors.name?.message}>
        <Input id="ie-name" aria-invalid={!!errors.name} {...register('name')} />
      </FormField>
      <FormField id="ie-description" label="Deskripsi" error={errors.description?.message}>
        <textarea
          id="ie-description"
          rows={3}
          aria-invalid={!!errors.description}
          className={selectClass + ' h-auto py-2'}
          {...register('description')}
        />
      </FormField>
      <div className="grid gap-3 sm:grid-cols-3">
        <FormField id="ie-start" label="Mulai (WIB)" error={errors.startsAt?.message}>
          <Input id="ie-start" type="datetime-local" {...register('startsAt')} />
        </FormField>
        <FormField id="ie-end" label="Selesai (WIB)" error={errors.endsAt?.message}>
          <Input id="ie-end" type="datetime-local" {...register('endsAt')} />
        </FormField>
        <FormField
          id="ie-deadline"
          label="Batas daftar (WIB)"
          error={errors.registrationDeadline?.message}
        >
          <Input id="ie-deadline" type="datetime-local" {...register('registrationDeadline')} />
        </FormField>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <FormField id="ie-place" label="Tempat" error={errors.place?.message}>
          <Input id="ie-place" {...register('place')} />
        </FormField>
        <FormField id="ie-audience" label="Peserta">
          <select id="ie-audience" className={selectClass} {...register('audience')}>
            {(Object.keys(AUDIENCE_LABEL) as EventAudience[]).map((a) => (
              <option key={a} value={a}>
                {AUDIENCE_LABEL[a]}
              </option>
            ))}
          </select>
        </FormField>
        <FormField
          id="ie-quota"
          label="Kuota"
          hint="Kosongkan bila tanpa batas"
          error={errors.quota?.message}
        >
          <Input id="ie-quota" inputMode="numeric" {...register('quota')} />
        </FormField>
      </div>
      <FormField
        id="ie-poster"
        label="Poster (opsional)"
        error={tooBig ? 'Poster lebih dari 2 MB' : undefined}
        hint={
          e?.poster && !poster
            ? `Sudah ada: ${e.poster.originalName}`
            : 'JPG, PNG, WebP · maks 2 MB'
        }
      >
        <label
          htmlFor="ie-poster"
          className="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-dashed border-border bg-card px-3 text-sm hover:bg-accent"
        >
          <ImageIcon className="size-4 text-muted-foreground" aria-hidden="true" />
          <span className="truncate">{poster ? poster.name : 'Pilih gambar…'}</span>
        </label>
        <input
          id="ie-poster"
          type="file"
          accept=".jpg,.jpeg,.png,.webp"
          className="sr-only"
          onChange={(ev) => setPoster(ev.target.files?.[0] ?? null)}
        />
      </FormField>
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
