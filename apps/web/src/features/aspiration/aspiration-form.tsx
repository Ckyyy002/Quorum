import { zodResolver } from '@hookform/resolvers/zod';
import { Paperclip } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FormField } from '@/features/auth/form-field';
import { EVIDENCE_ACCEPT } from '@/features/evidence/evidence';
import { ErrorText, selectClass } from '@/features/org/org-forms';
import {
  aspirationErrorMessage,
  CATEGORY_LABEL,
  MAX_ASPIRATION_BYTES,
  useSubmitAspiration,
  type Aspiration,
  type AspirationCategory,
} from './aspiration-api';

// The API checks the same rules (CreateAspirationDto); this only answers sooner.
const schema = z.object({
  category: z.enum(Object.keys(CATEGORY_LABEL) as [AspirationCategory, ...AspirationCategory[]]),
  title: z.string().trim().min(5, 'Judul minimal 5 karakter').max(150),
  body: z.string().trim().min(20, 'Ceritakan aspirasimu minimal 20 karakter').max(5000),
  anonymous: z.boolean(),
});
type Values = z.infer<typeof schema>;

/** US-16.1: send an aspiration; after sending, the tracking code is shown once more to keep. */
export function AspirationForm({ onDone }: { onDone: () => void }) {
  const submit = useSubmitAspiration();
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<{ aspiration: Aspiration; anonymous: boolean } | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { category: 'AKADEMIK', title: '', body: '', anonymous: false },
  });

  if (sent) {
    return (
      <div className="flex flex-col gap-2 rounded-xl border border-success/40 bg-success/5 p-5">
        <p className="font-semibold">Aspirasi terkirim. Terima kasih!</p>
        <p className="text-sm">
          Kode lacak: <span className="font-mono font-bold">{sent.aspiration.trackingCode}</span>
        </p>
        <p className="text-sm text-muted-foreground">
          {sent.anonymous
            ? 'Aspirasi anonim tidak menyimpan namamu sama sekali. Simpan kode ini: hanya dengan kode ini kamu bisa melacaknya.'
            : 'Kamu juga bisa melihatnya di tab Aspirasiku dan akan mendapat email setiap kali SW menanggapi.'}
        </p>
        <div>
          <Button size="sm" variant="outline" onClick={onDone}>
            Tutup
          </Button>
        </div>
      </div>
    );
  }

  const tooBig = !!file && file.size > MAX_ASPIRATION_BYTES;

  return (
    <form
      noValidate
      className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5"
      onSubmit={(e) =>
        void handleSubmit(async (values) => {
          if (tooBig) return;
          setError(null);
          try {
            const aspiration = await submit.mutateAsync({ ...values, file: file ?? undefined });
            setSent({ aspiration, anonymous: values.anonymous });
          } catch (err) {
            setError(aspirationErrorMessage(err));
          }
        })(e)
      }
    >
      <h2 className="text-lg font-bold">Kirim aspirasi</h2>
      <ErrorText>{error}</ErrorText>
      <div className="grid gap-3 sm:grid-cols-[200px_1fr]">
        <FormField id="aspiration-category" label="Kategori">
          <select id="aspiration-category" className={selectClass} {...register('category')}>
            {(Object.keys(CATEGORY_LABEL) as AspirationCategory[]).map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABEL[c]}
              </option>
            ))}
          </select>
        </FormField>
        <FormField id="aspiration-title" label="Judul" error={errors.title?.message}>
          <Input id="aspiration-title" aria-invalid={!!errors.title} {...register('title')} />
        </FormField>
      </div>
      <FormField id="aspiration-body" label="Isi aspirasi" error={errors.body?.message}>
        <textarea
          id="aspiration-body"
          rows={5}
          aria-invalid={!!errors.body}
          className={selectClass + ' h-auto py-2'}
          {...register('body')}
        />
      </FormField>
      <FormField
        id="aspiration-file"
        label="Lampiran (opsional)"
        error={tooBig ? 'Lampiran lebih dari 5 MB' : undefined}
        hint="JPG, PNG, WebP, PDF, DOCX, XLSX, PPTX · maks 5 MB"
      >
        <label
          htmlFor="aspiration-file"
          className="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-dashed border-border bg-card px-3 text-sm hover:bg-accent"
        >
          <Paperclip className="size-4 text-muted-foreground" aria-hidden="true" />
          <span className="truncate">{file ? file.name : 'Pilih file…'}</span>
        </label>
        <input
          id="aspiration-file"
          type="file"
          accept={EVIDENCE_ACCEPT}
          className="sr-only"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
      </FormField>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" {...register('anonymous')} />
        <span>
          Kirim secara anonim. Namamu tidak disimpan sama sekali, juga tidak untuk Departemen SW;
          kamu melacaknya dengan kode dan tidak mendapat email.
        </span>
      </label>
      <div className="flex gap-2">
        <Button type="submit" disabled={isSubmitting}>
          Kirim
        </Button>
        <Button type="button" variant="outline" onClick={onDone}>
          Batal
        </Button>
      </div>
    </form>
  );
}
