import { zodResolver } from '@hookform/resolvers/zod';
import { useState, type ReactNode } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FormField } from '@/features/auth/form-field';
import { ErrorText } from '@/features/org/org-forms';
import { dayInput } from '@/features/proker/labels';
import {
  DISBURSEMENT_ACCEPT,
  donationErrorMessage,
  MAX_DISBURSEMENT_BYTES,
  MAX_PROOF_BYTES,
  PROOF_ACCEPT,
  useDisburse,
  useDonate,
  useSaveDrive,
  type Drive,
} from './donation-api';

const rupiah = z.coerce.number<string>().int('Rupiah bulat').min(1, 'Minimal Rp 1');
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Jakarta' });

/** One required or optional file input with a client-side size check (the API checks again). */
function FileInput(props: {
  id: string;
  label: string;
  accept: string;
  maxBytes: number;
  file: File | null;
  onFile: (f: File | null) => void;
}) {
  const tooBig = !!props.file && props.file.size > props.maxBytes;
  return (
    <FormField
      id={props.id}
      label={props.label}
      error={tooBig ? `Maksimal ${props.maxBytes / 1024 / 1024} MB` : undefined}
    >
      <input
        id={props.id}
        type="file"
        accept={props.accept}
        className="text-sm"
        onChange={(e) => props.onFile(e.target.files?.[0] ?? null)}
      />
    </FormField>
  );
}

function Frame(props: {
  title: string;
  error: string | null;
  busy: boolean;
  onCancel?: () => void;
  submit: string;
  children: ReactNode;
  onSubmit: () => void;
}) {
  return (
    <form
      noValidate
      className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5"
      onSubmit={(e) => {
        e.preventDefault();
        props.onSubmit();
      }}
    >
      <h2 className="text-lg font-bold">{props.title}</h2>
      <ErrorText>{props.error}</ErrorText>
      <div className="grid gap-3 sm:grid-cols-2">{props.children}</div>
      <div className="flex gap-2">
        <Button type="submit" disabled={props.busy}>
          {props.submit}
        </Button>
        {props.onCancel && (
          <Button type="button" variant="outline" onClick={props.onCancel}>
            Batal
          </Button>
        )}
      </div>
    </form>
  );
}

// Same rules as CreateDriveDto + periodProblem.
const driveSchema = z
  .object({
    title: z.string().trim().min(3, 'Judul minimal 3 karakter').max(150),
    description: z.string().trim().min(10, 'Deskripsi minimal 10 karakter').max(3000),
    target: rupiah,
    startsOn: z.string().min(1, 'Pilih tanggal mulai'),
    endsOn: z.string().min(1, 'Pilih tanggal selesai'),
    officialAccount: z.string().trim().min(5, 'Rekening resmi wajib diisi').max(200),
  })
  .refine((v) => v.endsOn >= v.startsOn, {
    path: ['endsOn'],
    message: 'Selesai tidak boleh sebelum mulai',
  });

/** US-22.1: open or edit a drive (Kadep/Sekdep SSD; the API checks again). */
export function DriveForm({
  current,
  onDone,
}: {
  current?: Drive;
  onDone: (saved?: Drive) => void;
}) {
  const save = useSaveDrive(current?.id);
  const [poster, setPoster] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm({
    resolver: zodResolver(driveSchema),
    defaultValues: {
      title: current?.title ?? '',
      description: current?.description ?? '',
      target: String(current?.target ?? ''),
      startsOn: current ? dayInput(current.startsOn) : '',
      endsOn: current ? dayInput(current.endsOn) : '',
      officialAccount: current?.officialAccount ?? '',
    },
  });
  const errors = formState.errors;

  return (
    <Frame
      title={current ? 'Ubah penggalangan' : 'Buka penggalangan dana'}
      error={error}
      busy={formState.isSubmitting}
      submit="Simpan"
      onCancel={() => onDone()}
      onSubmit={() =>
        void handleSubmit(async (v) => {
          if (poster && poster.size > MAX_PROOF_BYTES) return;
          setError(null);
          try {
            onDone(await save.mutateAsync({ ...v, poster: poster ?? undefined }));
          } catch (err) {
            setError(donationErrorMessage(err));
          }
        })()
      }
    >
      <FormField id="drive-title" label="Judul" error={errors.title?.message}>
        <Input id="drive-title" {...register('title')} />
      </FormField>
      <FormField id="drive-target" label="Target (rupiah)" error={errors.target?.message}>
        <Input id="drive-target" inputMode="numeric" {...register('target')} />
      </FormField>
      <FormField id="drive-start" label="Mulai" error={errors.startsOn?.message}>
        <Input id="drive-start" type="date" {...register('startsOn')} />
      </FormField>
      <FormField id="drive-end" label="Selesai" error={errors.endsOn?.message}>
        <Input id="drive-end" type="date" {...register('endsOn')} />
      </FormField>
      <FormField id="drive-account" label="Rekening resmi" error={errors.officialAccount?.message}>
        <Input
          id="drive-account"
          placeholder="BNI 0123456789 a.n. HMTC ITS"
          {...register('officialAccount')}
        />
      </FormField>
      <FileInput
        id="drive-poster"
        label="Poster (opsional, maks. 2 MB)"
        accept=".jpg,.jpeg,.png,.webp"
        maxBytes={MAX_PROOF_BYTES}
        file={poster}
        onFile={setPoster}
      />
      <div className="sm:col-span-2">
        <FormField id="drive-description" label="Deskripsi" error={errors.description?.message}>
          <textarea
            id="drive-description"
            rows={3}
            className="w-full rounded-lg border border-input bg-card px-3 py-2 text-sm"
            {...register('description')}
          />
        </FormField>
      </div>
    </Frame>
  );
}

// Same rules as CreateDonationDto + transferProblem.
const donateSchema = z
  .object({
    amount: rupiah,
    transferredOn: z.string().min(1, 'Pilih tanggal transfer'),
    anonymous: z.boolean(),
    displayName: z.string().trim().max(100),
  })
  .refine((v) => v.anonymous || v.displayName.length >= 2, {
    path: ['displayName'],
    message: 'Tulis nama yang ditampilkan, atau pilih anonim',
  })
  .refine((v) => v.transferredOn <= today(), {
    path: ['transferredOn'],
    message: 'Tanggal transfer tidak boleh di masa depan',
  });

/** US-22.2: report a transfer with its proof; SSD verifies it before it counts. */
export function DonateForm({
  driveId,
  onDone,
}: {
  driveId: string;
  onDone: (sent?: boolean) => void;
}) {
  const donate = useDonate(driveId);
  const [proof, setProof] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, control, formState } = useForm({
    resolver: zodResolver(donateSchema),
    defaultValues: { amount: '', transferredOn: today(), anonymous: false, displayName: '' },
  });
  const anonymous = useWatch({ control, name: 'anonymous' });
  const errors = formState.errors;

  return (
    <Frame
      title="Laporkan donasi"
      error={error}
      busy={formState.isSubmitting}
      submit="Kirim"
      onCancel={onDone}
      onSubmit={() =>
        void handleSubmit(async (v) => {
          if (!proof) return setError('Lampirkan bukti transfer.');
          if (proof.size > MAX_PROOF_BYTES) return;
          setError(null);
          try {
            await donate.mutateAsync({ ...v, proof });
            onDone(true);
          } catch (err) {
            setError(donationErrorMessage(err));
          }
        })()
      }
    >
      <FormField id="donate-amount" label="Nominal (rupiah)" error={errors.amount?.message}>
        <Input id="donate-amount" inputMode="numeric" {...register('amount')} />
      </FormField>
      <FormField id="donate-date" label="Tanggal transfer" error={errors.transferredOn?.message}>
        <Input id="donate-date" type="date" {...register('transferredOn')} />
      </FormField>
      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" {...register('anonymous')} />
        Tampilkan sebagai "Anonim" (nama tidak terlihat, juga oleh SSD)
      </label>
      {!anonymous && (
        <FormField
          id="donate-name"
          label="Nama yang ditampilkan"
          error={errors.displayName?.message}
        >
          <Input id="donate-name" {...register('displayName')} />
        </FormField>
      )}
      <FileInput
        id="donate-proof"
        label="Bukti transfer (JPG, PNG, PDF, maks. 2 MB)"
        accept={PROOF_ACCEPT}
        maxBytes={MAX_PROOF_BYTES}
        file={proof}
        onFile={setProof}
      />
    </Frame>
  );
}

const disburseSchema = z.object({
  disbursedOn: z.string().min(1, 'Pilih tanggal'),
  recipient: z.string().trim().min(3, 'Penerima wajib diisi').max(150),
  amount: rupiah,
  description: z.string().trim().min(5, 'Keterangan minimal 5 karakter').max(1000),
});

/** US-22.4: record money paid out; the API refuses more than the verified donations left (409). */
export function DisbursementForm({
  driveId,
  balance,
  onDone,
}: {
  driveId: string;
  balance: number;
  onDone: () => void;
}) {
  const disburse = useDisburse(driveId);
  const [proof, setProof] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm({
    resolver: zodResolver(
      disburseSchema.refine((v) => v.amount <= balance, {
        path: ['amount'],
        message: 'Melebihi saldo terverifikasi',
      }),
    ),
    defaultValues: { disbursedOn: today(), recipient: '', amount: '', description: '' },
  });
  const errors = formState.errors;

  return (
    <Frame
      title="Catat penyaluran"
      error={error}
      busy={formState.isSubmitting}
      submit="Simpan"
      onCancel={onDone}
      onSubmit={() =>
        void handleSubmit(async (v) => {
          if (!proof) return setError('Lampirkan bukti penyaluran.');
          if (proof.size > MAX_DISBURSEMENT_BYTES) return;
          setError(null);
          try {
            await disburse.mutateAsync({ ...v, proof });
            onDone();
          } catch (err) {
            setError(donationErrorMessage(err));
          }
        })()
      }
    >
      <FormField id="disburse-date" label="Tanggal" error={errors.disbursedOn?.message}>
        <Input id="disburse-date" type="date" {...register('disbursedOn')} />
      </FormField>
      <FormField id="disburse-amount" label="Nominal (rupiah)" error={errors.amount?.message}>
        <Input id="disburse-amount" inputMode="numeric" {...register('amount')} />
      </FormField>
      <FormField id="disburse-recipient" label="Penerima" error={errors.recipient?.message}>
        <Input id="disburse-recipient" {...register('recipient')} />
      </FormField>
      <FileInput
        id="disburse-proof"
        label="Bukti (gambar/PDF, maks. 10 MB)"
        accept={DISBURSEMENT_ACCEPT}
        maxBytes={MAX_DISBURSEMENT_BYTES}
        file={proof}
        onFile={setProof}
      />
      <div className="sm:col-span-2">
        <FormField id="disburse-description" label="Keterangan" error={errors.description?.message}>
          <Input id="disburse-description" {...register('description')} />
        </FormField>
      </div>
    </Frame>
  );
}
