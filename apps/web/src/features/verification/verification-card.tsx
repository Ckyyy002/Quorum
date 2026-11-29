import { zodResolver } from '@hookform/resolvers/zod';
import { BadgeCheck } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FormField } from '@/features/auth/form-field';
import { ErrorText } from '@/features/org/org-forms';
import {
  useMyVerification,
  useRequestVerification,
  verificationErrorMessage,
  type Verification,
} from './verification-api';

// The API checks the same rules (RequestVerificationDto + batchYearProblem); this only answers sooner.
const thisYear = new Date().getFullYear();
const schema = z.object({
  nrp: z.string().regex(/^\d{10}$/, 'NRP terdiri dari 10 digit'),
  batchYear: z.coerce
    .number<string>()
    .int('Angkatan berupa tahun')
    .min(2000, 'Angkatan mulai 2000')
    .max(thisYear, `Angkatan paling lambat ${thisYear}`),
});
type Values = z.infer<typeof schema>;

/**
 * US-14.1: a logged-in user without a jabatan asks to be verified as Mahasiswa TC, sees the request waiting,
 * or reads why it was rejected and applies again.
 */
export function VerificationCard({ verified }: { verified: boolean }) {
  const mine = useMyVerification();
  if (mine.isPending) return null;
  const latest = mine.data ?? null;

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5">
      <h2 className="text-lg font-bold">Verifikasi Mahasiswa TC</h2>
      {verified || latest?.status === 'APPROVED' ? (
        <p className="flex items-center gap-2 text-sm">
          <BadgeCheck className="size-5 text-success" aria-hidden />
          Kamu sudah terverifikasi sebagai Mahasiswa TC.
        </p>
      ) : latest?.status === 'PENDING' ? (
        <p className="text-sm text-muted-foreground">
          Pengajuanmu (NRP {latest.nrp}, angkatan {latest.batchYear}) sedang menunggu verifikasi
          Admin. Kamu akan mendapat email setelah diputuskan.
        </p>
      ) : (
        <RequestForm latest={latest} />
      )}
    </div>
  );
}

function RequestForm({ latest }: { latest: Verification | null }) {
  const request = useRequestVerification();
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.input<typeof schema>, unknown, Values>({
    resolver: zodResolver(schema),
    defaultValues: { nrp: latest?.nrp ?? '', batchYear: String(latest?.batchYear ?? '') },
  });

  return (
    <form
      noValidate
      className="flex flex-col gap-3"
      onSubmit={(e) =>
        void handleSubmit(async (values) => {
          setError(null);
          try {
            await request.mutateAsync(values);
          } catch (err) {
            setError(verificationErrorMessage(err));
          }
        })(e)
      }
    >
      {latest && (latest.status === 'REJECTED' || latest.status === 'REVOKED') ? (
        <p className="text-sm">
          Pengajuan sebelumnya {latest.status === 'REJECTED' ? 'ditolak' : 'dicabut'}
          {latest.reason && `: ${latest.reason}`}. Kamu bisa mengajukan lagi.
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">
          Mahasiswa TC yang terverifikasi bisa memakai layanan departemen HMTC. Admin memeriksa NRP
          dan angkatanmu.
        </p>
      )}
      <ErrorText>{error}</ErrorText>
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField id="verification-nrp" label="NRP" error={errors.nrp?.message}>
          <Input
            id="verification-nrp"
            inputMode="numeric"
            aria-invalid={!!errors.nrp}
            {...register('nrp')}
          />
        </FormField>
        <FormField id="verification-batch" label="Angkatan" error={errors.batchYear?.message}>
          <Input
            id="verification-batch"
            inputMode="numeric"
            placeholder={String(thisYear)}
            aria-invalid={!!errors.batchYear}
            {...register('batchYear')}
          />
        </FormField>
      </div>
      <div>
        <Button type="submit" disabled={isSubmitting}>
          Ajukan verifikasi
        </Button>
      </div>
    </form>
  );
}
