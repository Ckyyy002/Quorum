import { zodResolver } from '@hookform/resolvers/zod';
import { ImageIcon } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FormField } from '@/features/auth/form-field';
import { ErrorText, selectClass } from '@/features/org/org-forms';
import { dayInput } from '@/features/proker/labels';
import {
  CATEGORY_LABEL,
  competitionErrorMessage,
  LEVEL_LABEL,
  MAX_POSTER_BYTES,
  POSTER_ACCEPT,
  useSaveCompetition,
  type Competition,
  type CompetitionCategory,
  type CompetitionLevel,
} from './competition-api';

// The API checks the same rules (CreateCompetitionDto + deadlineProblem); this only answers sooner.
const schema = z.object({
  name: z.string().trim().min(3, 'Nama minimal 3 karakter').max(150),
  organizer: z.string().trim().min(2, 'Penyelenggara wajib diisi').max(150),
  category: z.enum(Object.keys(CATEGORY_LABEL) as [CompetitionCategory, ...CompetitionCategory[]]),
  level: z.enum(Object.keys(LEVEL_LABEL) as [CompetitionLevel, ...CompetitionLevel[]]),
  registrationDeadline: z.string().min(1, 'Pilih batas pendaftaran'),
  fee: z.coerce
    .number<string>()
    .int('Biaya dalam rupiah bulat')
    .min(0, 'Biaya tidak boleh negatif'),
  link: z.url({ protocol: /^https?$/, error: 'Link harus diawali http:// atau https://' }),
});
type Values = z.infer<typeof schema>;

/** US-17.1, 17.2: post a competition or edit one (RT only; the API checks again). */
export function CompetitionForm(props: {
  current?: Competition;
  onDone: (saved?: Competition) => void;
}) {
  const save = useSaveCompetition(props.current?.id);
  const [poster, setPoster] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const c = props.current;
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.input<typeof schema>, unknown, Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: c?.name ?? '',
      organizer: c?.organizer ?? '',
      category: c?.category ?? 'CP',
      level: c?.level ?? 'NASIONAL',
      registrationDeadline: c ? dayInput(c.registrationDeadline) : '',
      fee: String(c?.fee ?? 0),
      link: c?.link ?? '',
    },
  });
  const tooBig = !!poster && poster.size > MAX_POSTER_BYTES;

  return (
    <form
      noValidate
      className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5"
      onSubmit={(e) =>
        void handleSubmit(async (values) => {
          if (tooBig) return;
          setError(null);
          try {
            props.onDone(await save.mutateAsync({ ...values, poster: poster ?? undefined }));
          } catch (err) {
            setError(competitionErrorMessage(err));
          }
        })(e)
      }
    >
      <h2 className="text-lg font-bold">{c ? 'Ubah lomba' : 'Tambah lomba'}</h2>
      <ErrorText>{error}</ErrorText>
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField id="competition-name" label="Nama lomba" error={errors.name?.message}>
          <Input id="competition-name" aria-invalid={!!errors.name} {...register('name')} />
        </FormField>
        <FormField
          id="competition-organizer"
          label="Penyelenggara"
          error={errors.organizer?.message}
        >
          <Input
            id="competition-organizer"
            aria-invalid={!!errors.organizer}
            {...register('organizer')}
          />
        </FormField>
        <FormField id="competition-category" label="Kategori">
          <select id="competition-category" className={selectClass} {...register('category')}>
            {(Object.keys(CATEGORY_LABEL) as CompetitionCategory[]).map((k) => (
              <option key={k} value={k}>
                {CATEGORY_LABEL[k]}
              </option>
            ))}
          </select>
        </FormField>
        <FormField id="competition-level" label="Tingkat">
          <select id="competition-level" className={selectClass} {...register('level')}>
            {(Object.keys(LEVEL_LABEL) as CompetitionLevel[]).map((k) => (
              <option key={k} value={k}>
                {LEVEL_LABEL[k]}
              </option>
            ))}
          </select>
        </FormField>
        <FormField
          id="competition-deadline"
          label="Batas pendaftaran"
          error={errors.registrationDeadline?.message}
        >
          <Input
            id="competition-deadline"
            type="date"
            aria-invalid={!!errors.registrationDeadline}
            {...register('registrationDeadline')}
          />
        </FormField>
        <FormField id="competition-fee" label="Biaya (Rp, 0 = gratis)" error={errors.fee?.message}>
          <Input
            id="competition-fee"
            inputMode="numeric"
            aria-invalid={!!errors.fee}
            {...register('fee')}
          />
        </FormField>
      </div>
      <FormField id="competition-link" label="Link resmi" error={errors.link?.message}>
        <Input
          id="competition-link"
          type="url"
          placeholder="https://"
          aria-invalid={!!errors.link}
          {...register('link')}
        />
      </FormField>
      <FormField
        id="competition-poster"
        label="Poster (opsional)"
        error={tooBig ? 'Poster lebih dari 2 MB' : undefined}
        hint={
          c?.poster && !poster
            ? `Sudah ada: ${c.poster.originalName} (pilih gambar baru untuk mengganti)`
            : 'JPG, PNG, WebP · maks 2 MB'
        }
      >
        <label
          htmlFor="competition-poster"
          className="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-dashed border-border bg-card px-3 text-sm hover:bg-accent"
        >
          <ImageIcon className="size-4 text-muted-foreground" aria-hidden="true" />
          <span className="truncate">{poster ? poster.name : 'Pilih gambar…'}</span>
        </label>
        <input
          id="competition-poster"
          type="file"
          accept={POSTER_ACCEPT}
          className="sr-only"
          onChange={(e) => setPoster(e.target.files?.[0] ?? null)}
        />
      </FormField>
      <div className="flex gap-2">
        <Button type="submit" disabled={isSubmitting}>
          Simpan
        </Button>
        <Button type="button" variant="outline" onClick={() => props.onDone()}>
          Batal
        </Button>
      </div>
    </form>
  );
}
