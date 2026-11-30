import { zodResolver } from '@hookform/resolvers/zod';
import { Plus, X } from 'lucide-react';
import { useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FormField } from '@/features/auth/form-field';
import { ErrorText, selectClass } from '@/features/org/org-forms';
import { merchErrorMessage, useSaveProduct, type Product } from './merch-api';

const rupiah = z.coerce
  .number<string>()
  .int('Rupiah bulat')
  .min(0, 'Tidak boleh negatif')
  .max(100_000_000, 'Terlalu besar');

// The API checks the same rules (CreateProductDto); this only answers sooner.
const schema = z.object({
  name: z.string().trim().min(3, 'Nama minimal 3 karakter').max(100),
  description: z.string().trim().min(10, 'Deskripsi minimal 10 karakter').max(2000),
  price: rupiah,
  costPrice: rupiah,
  variants: z
    .array(
      z.object({
        name: z.string().trim().min(1, 'Nama varian wajib').max(50),
        stock: z.coerce.number<string>().int('Bilangan bulat').min(0, 'Tidak boleh negatif'),
      }),
    )
    .min(1, 'Minimal satu varian')
    .refine(
      (vs) => new Set(vs.map((v) => v.name.trim().toLowerCase())).size === vs.length,
      'Nama varian harus berbeda',
    ),
});
type Values = z.infer<typeof schema>;

/**
 * US-19.1: a new product with its variants and opening stock, or an edit of name, description and prices
 * (variants and stock change through their own actions so every change lands in the stock log).
 */
export function ProductForm(props: { current?: Product; onDone: () => void }) {
  const p = props.current;
  const save = useSaveProduct(p?.id);
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.input<typeof schema>, unknown, Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: p?.name ?? '',
      description: p?.description ?? '',
      price: String(p?.price ?? ''),
      costPrice: String(p?.costPrice ?? ''),
      // An edit sends no variants; this placeholder only satisfies the schema.
      variants: p ? [{ name: '-', stock: '0' }] : [{ name: '', stock: '0' }],
    },
  });
  const variants = useFieldArray({ control, name: 'variants' });

  return (
    <form
      noValidate
      className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5"
      onSubmit={(e) =>
        void handleSubmit(async ({ variants: vs, ...values }) => {
          setError(null);
          try {
            await save.mutateAsync(p ? values : { ...values, variants: vs });
            props.onDone();
          } catch (err) {
            setError(merchErrorMessage(err));
          }
        })(e)
      }
    >
      <h2 className="text-lg font-bold">{p ? 'Ubah produk' : 'Tambah produk'}</h2>
      <ErrorText>{error}</ErrorText>
      <FormField id="product-name" label="Nama" error={errors.name?.message}>
        <Input id="product-name" aria-invalid={!!errors.name} {...register('name')} />
      </FormField>
      <FormField id="product-description" label="Deskripsi" error={errors.description?.message}>
        <textarea
          id="product-description"
          rows={3}
          aria-invalid={!!errors.description}
          className={selectClass + ' h-auto py-2'}
          {...register('description')}
        />
      </FormField>
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField id="product-price" label="Harga jual (Rp)" error={errors.price?.message}>
          <Input id="product-price" inputMode="numeric" {...register('price')} />
        </FormField>
        <FormField
          id="product-cost"
          label="Harga pokok (Rp)"
          hint="Hanya terlihat oleh EDD dan Sekjen Keuangan"
          error={errors.costPrice?.message}
        >
          <Input id="product-cost" inputMode="numeric" {...register('costPrice')} />
        </FormField>
      </div>
      {!p && (
        <fieldset className="flex flex-col gap-2">
          <legend className="pb-1 text-sm font-medium">Varian dan stok awal</legend>
          {variants.fields.map((field, i) => (
            <div key={field.id} className="flex items-start gap-2">
              <Input
                aria-label={`Nama varian ${i + 1}`}
                placeholder="mis. M, Hitam / L"
                {...register(`variants.${i}.name`)}
              />
              <Input
                aria-label={`Stok awal varian ${i + 1}`}
                inputMode="numeric"
                className="w-28"
                {...register(`variants.${i}.stock`)}
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={`Hapus varian ${i + 1}`}
                disabled={variants.fields.length === 1}
                onClick={() => variants.remove(i)}
              >
                <X className="size-4" />
              </Button>
            </div>
          ))}
          <ErrorText>
            {errors.variants?.root?.message ??
              errors.variants?.message ??
              errors.variants?.find?.((v) => v?.name || v?.stock)?.name?.message ??
              errors.variants?.find?.((v) => v?.stock)?.stock?.message ??
              null}
          </ErrorText>
          <div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => variants.append({ name: '', stock: '0' })}
            >
              <Plus className="size-4" /> Varian
            </Button>
          </div>
        </fieldset>
      )}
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
