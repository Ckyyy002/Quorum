import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FormField } from '@/features/auth/form-field';
import { ErrorText } from '@/features/org/org-forms';
import { dateTimeInput, fromDateTimeInput } from '@/features/proker/labels';
import { programErrorMessage, useAddSession, useSaveProgram, type Program } from './program-api';

/** "2024, 2025" → [2024, 2025]; empty → every batch. */
const batchList = z
  .string()
  .trim()
  .refine(
    (s) => s === '' || /^\d{4}(\s*,\s*\d{4})*$/.test(s),
    'Tulis tahun angkatan, pisahkan dengan koma',
  )
  .transform((s) => (s === '' ? [] : [...new Set(s.split(',').map((y) => Number(y.trim())))]));

// The API checks the same rules (CreateProgramDto + windowProblem); this only answers sooner.
const schema = z
  .object({
    name: z.string().trim().min(3, 'Nama minimal 3 karakter').max(150),
    description: z.string().trim().min(10, 'Deskripsi minimal 10 karakter').max(3000),
    targetBatches: batchList,
    quota: z.union([z.literal(''), z.coerce.number<string>().int().min(1, 'Kuota minimal 1')]),
    registrationOpensAt: z.string().min(1, 'Pilih waktu buka'),
    registrationClosesAt: z.string().min(1, 'Pilih waktu tutup'),
    passThreshold: z.coerce
      .number<string>()
      .int('Bilangan bulat')
      .min(1, 'Minimal 1 %')
      .max(100, 'Maksimal 100 %'),
    selective: z.boolean(),
  })
  .refine((v) => v.registrationClosesAt > v.registrationOpensAt, {
    path: ['registrationClosesAt'],
    message: 'Pendaftaran harus ditutup setelah dibuka',
  });

/** US-15.1: draft or edit a program (SRD only; the API checks again). `selective` is fixed after creation. */
export function ProgramForm({
  current,
  onDone,
}: {
  current?: Program;
  onDone: (saved?: Program) => void;
}) {
  const save = useSaveProgram(current?.id);
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      name: current?.name ?? '',
      description: current?.description ?? '',
      targetBatches: current?.targetBatches.join(', ') ?? '',
      quota: current?.quota == null ? '' : String(current.quota),
      registrationOpensAt: current ? dateTimeInput(current.registrationOpensAt) : '',
      registrationClosesAt: current ? dateTimeInput(current.registrationClosesAt) : '',
      passThreshold: String(current?.passThreshold ?? 75),
      selective: current?.selective ?? false,
    },
  });
  const errors = formState.errors;

  return (
    <form
      noValidate
      className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5"
      onSubmit={(e) =>
        void handleSubmit(async ({ selective, ...v }) => {
          setError(null);
          try {
            onDone(
              await save.mutateAsync({
                ...v,
                quota: v.quota === '' ? null : v.quota,
                registrationOpensAt: fromDateTimeInput(v.registrationOpensAt),
                registrationClosesAt: fromDateTimeInput(v.registrationClosesAt),
                ...(!current && { selective }),
              }),
            );
          } catch (err) {
            setError(programErrorMessage(err));
          }
        })(e)
      }
    >
      <h2 className="text-lg font-bold">{current ? 'Ubah program' : 'Buat program'}</h2>
      <ErrorText>{error}</ErrorText>
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField id="program-name" label="Nama program" error={errors.name?.message}>
          <Input id="program-name" aria-invalid={!!errors.name} {...register('name')} />
        </FormField>
        <FormField
          id="program-batches"
          label="Target angkatan (kosong = semua)"
          error={errors.targetBatches?.message}
        >
          <Input id="program-batches" placeholder="2024, 2025" {...register('targetBatches')} />
        </FormField>
        <FormField
          id="program-opens"
          label="Pendaftaran dibuka (WIB)"
          error={errors.registrationOpensAt?.message}
        >
          <Input id="program-opens" type="datetime-local" {...register('registrationOpensAt')} />
        </FormField>
        <FormField
          id="program-closes"
          label="Pendaftaran ditutup (WIB)"
          error={errors.registrationClosesAt?.message}
        >
          <Input id="program-closes" type="datetime-local" {...register('registrationClosesAt')} />
        </FormField>
        <FormField
          id="program-quota"
          label="Kuota (kosong = tanpa batas)"
          error={errors.quota?.message}
        >
          <Input id="program-quota" inputMode="numeric" {...register('quota')} />
        </FormField>
        <FormField
          id="program-threshold"
          label="Ambang lulus (% kehadiran)"
          error={errors.passThreshold?.message}
        >
          <Input id="program-threshold" inputMode="numeric" {...register('passThreshold')} />
        </FormField>
      </div>
      <FormField id="program-description" label="Deskripsi" error={errors.description?.message}>
        <textarea
          id="program-description"
          rows={4}
          className="rounded-lg border border-input bg-card px-3 py-2 text-sm"
          {...register('description')}
        />
      </FormField>
      {!current && (
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" {...register('selective')} />
          Program selektif (pendaftar diterima atau ditolak oleh SRD)
        </label>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={formState.isSubmitting}>
          Simpan
        </Button>
        <Button type="button" variant="outline" onClick={() => onDone()}>
          Batal
        </Button>
      </div>
    </form>
  );
}

const sessionSchema = z
  .object({
    title: z.string().trim().min(3, 'Judul minimal 3 karakter').max(150),
    startsAt: z.string().min(1, 'Pilih waktu mulai'),
    endsAt: z.string().min(1, 'Pilih waktu selesai'),
    place: z.string().trim().min(2, 'Tempat wajib diisi').max(150),
  })
  .refine((v) => v.endsAt > v.startsAt, {
    path: ['endsAt'],
    message: 'Selesai harus setelah mulai',
  });

/** US-15.1: add a session to a program that is not closed. */
export function SessionForm({ programId, onDone }: { programId: string; onDone: () => void }) {
  const add = useAddSession(programId);
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm({
    resolver: zodResolver(sessionSchema),
    defaultValues: { title: '', startsAt: '', endsAt: '', place: '' },
  });
  const errors = formState.errors;

  return (
    <form
      noValidate
      className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-2"
      onSubmit={(e) =>
        void handleSubmit(async (v) => {
          setError(null);
          try {
            await add.mutateAsync({
              ...v,
              startsAt: fromDateTimeInput(v.startsAt),
              endsAt: fromDateTimeInput(v.endsAt),
            });
            onDone();
          } catch (err) {
            setError(programErrorMessage(err));
          }
        })(e)
      }
    >
      <div className="sm:col-span-2">
        <ErrorText>{error}</ErrorText>
      </div>
      <FormField id="session-title" label="Judul sesi" error={errors.title?.message}>
        <Input id="session-title" {...register('title')} />
      </FormField>
      <FormField id="session-place" label="Tempat" error={errors.place?.message}>
        <Input id="session-place" {...register('place')} />
      </FormField>
      <FormField id="session-start" label="Mulai (WIB)" error={errors.startsAt?.message}>
        <Input id="session-start" type="datetime-local" {...register('startsAt')} />
      </FormField>
      <FormField id="session-end" label="Selesai (WIB)" error={errors.endsAt?.message}>
        <Input id="session-end" type="datetime-local" {...register('endsAt')} />
      </FormField>
      <div className="flex gap-2 sm:col-span-2">
        <Button type="submit" disabled={formState.isSubmitting}>
          Tambah sesi
        </Button>
        <Button type="button" variant="outline" onClick={onDone}>
          Batal
        </Button>
      </div>
    </form>
  );
}
