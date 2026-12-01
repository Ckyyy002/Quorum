import { zodResolver } from '@hookform/resolvers/zod';
import { useState, type ReactNode } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FormField } from '@/features/auth/form-field';
import { ErrorText, selectClass } from '@/features/org/org-forms';
import { dayInput } from '@/features/proker/labels';
import { useProkers } from '@/features/proker/proker-api';
import {
  COLLABORATION_KIND_LABEL,
  PARTNER_KIND_LABEL,
  relationsErrorMessage,
  useAlumni,
  useFileRequest,
  usePartners,
  useSave,
  type Alumnus,
  type Collaboration,
  type CollaborationKind,
  type Partner,
} from './relations-api';

const keys = <K extends string>(labels: Record<K, string>) => Object.keys(labels) as [K, ...K[]];
/** An optional text field: empty means "not given", so it is left out of the request. */
const optional = (max: number) => z.string().trim().max(max);
const orUndefined = (s: string) => s || undefined;

/** Shared frame: title, API error, fields, and the save/cancel buttons. */
function FormCard(props: {
  title: string;
  error: string | null;
  busy: boolean;
  onSubmit: () => void;
  onCancel: () => void;
  children: ReactNode;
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
          Simpan
        </Button>
        <Button type="button" variant="outline" onClick={props.onCancel}>
          Batal
        </Button>
      </div>
    </form>
  );
}

/** Runs the save and turns an API error into an Indonesian message. */
function useSubmit() {
  const [error, setError] = useState<string | null>(null);
  const run = async (save: () => Promise<unknown>, done: () => void) => {
    setError(null);
    try {
      await save();
      done();
    } catch (err) {
      setError(relationsErrorMessage(err));
    }
  };
  return { error, run };
}

// Same rules as CreatePartnerDto on the API.
const partnerSchema = z.object({
  name: z.string().trim().min(2, 'Nama minimal 2 karakter').max(150),
  kind: z.enum(keys(PARTNER_KIND_LABEL)),
  contactPerson: z.string().trim().min(3, 'Contact person wajib diisi').max(150),
  notes: optional(2000),
});

/** US-21.1: add or edit a partner (EA only; the API checks again). */
export function PartnerForm({ current, onDone }: { current?: Partner; onDone: () => void }) {
  const save = useSave<object>('/partners', current?.id);
  const { error, run } = useSubmit();
  const { register, handleSubmit, formState } = useForm({
    resolver: zodResolver(partnerSchema),
    defaultValues: {
      name: current?.name ?? '',
      kind: current?.kind ?? 'PERUSAHAAN',
      contactPerson: current?.contactPerson ?? '',
      notes: current?.notes ?? '',
    },
  });
  const errors = formState.errors;

  return (
    <FormCard
      title={current ? 'Ubah mitra' : 'Tambah mitra'}
      error={error}
      busy={formState.isSubmitting}
      onCancel={onDone}
      onSubmit={() =>
        void handleSubmit((v) =>
          run(() => save.mutateAsync({ ...v, notes: orUndefined(v.notes) }), onDone),
        )()
      }
    >
      <FormField id="partner-name" label="Nama" error={errors.name?.message}>
        <Input id="partner-name" aria-invalid={!!errors.name} {...register('name')} />
      </FormField>
      <FormField id="partner-kind" label="Jenis">
        <select id="partner-kind" className={selectClass} {...register('kind')}>
          {keys(PARTNER_KIND_LABEL).map((k) => (
            <option key={k} value={k}>
              {PARTNER_KIND_LABEL[k]}
            </option>
          ))}
        </select>
      </FormField>
      <FormField id="partner-contact" label="Contact person" error={errors.contactPerson?.message}>
        <Input
          id="partner-contact"
          aria-invalid={!!errors.contactPerson}
          {...register('contactPerson')}
        />
      </FormField>
      <FormField id="partner-notes" label="Catatan (opsional)" error={errors.notes?.message}>
        <Input id="partner-notes" {...register('notes')} />
      </FormField>
    </FormCard>
  );
}

// Same rules as CreateAlumnusDto, plus the consent rule of contactProblem.
const alumnusSchema = z
  .object({
    name: z.string().trim().min(3, 'Nama minimal 3 karakter').max(100),
    batchYear: z.coerce
      .number<string>()
      .int('Angkatan berupa tahun')
      .min(1960, 'Angkatan tidak valid')
      .max(2100, 'Angkatan tidak valid'),
    company: optional(150),
    position: optional(150),
    field: optional(100),
    consentToContact: z.boolean(),
    contact: optional(150),
  })
  .refine((v) => v.consentToContact || !v.contact, {
    path: ['contact'],
    message: 'Kontak hanya boleh disimpan jika alumni setuju dihubungi',
  });

/** US-21.2: add or edit an alumnus. Unticking consent erases the stored contact (the API does it). */
export function AlumnusForm({ current, onDone }: { current?: Alumnus; onDone: () => void }) {
  const save = useSave<object>('/alumni', current?.id);
  const { error, run } = useSubmit();
  const { register, handleSubmit, control, formState } = useForm({
    resolver: zodResolver(alumnusSchema),
    defaultValues: {
      name: current?.name ?? '',
      batchYear: String(current?.batchYear ?? ''),
      company: current?.company ?? '',
      position: current?.position ?? '',
      field: current?.field ?? '',
      consentToContact: current?.consentToContact ?? false,
      contact: current?.contact ?? '',
    },
  });
  const errors = formState.errors;
  const consent = useWatch({ control, name: 'consentToContact' });

  return (
    <FormCard
      title={current ? 'Ubah alumni' : 'Tambah alumni'}
      error={error}
      busy={formState.isSubmitting}
      onCancel={onDone}
      onSubmit={() =>
        void handleSubmit((v) =>
          run(
            () =>
              save.mutateAsync({
                ...v,
                company: orUndefined(v.company),
                position: orUndefined(v.position),
                field: orUndefined(v.field),
                contact: v.consentToContact ? orUndefined(v.contact) : undefined,
              }),
            onDone,
          ),
        )()
      }
    >
      <FormField id="alumnus-name" label="Nama" error={errors.name?.message}>
        <Input id="alumnus-name" aria-invalid={!!errors.name} {...register('name')} />
      </FormField>
      <FormField id="alumnus-batch" label="Angkatan" error={errors.batchYear?.message}>
        <Input
          id="alumnus-batch"
          inputMode="numeric"
          aria-invalid={!!errors.batchYear}
          {...register('batchYear')}
        />
      </FormField>
      <FormField id="alumnus-company" label="Perusahaan (opsional)">
        <Input id="alumnus-company" {...register('company')} />
      </FormField>
      <FormField id="alumnus-position" label="Posisi (opsional)">
        <Input id="alumnus-position" {...register('position')} />
      </FormField>
      <FormField id="alumnus-field" label="Bidang (opsional)">
        <Input id="alumnus-field" {...register('field')} />
      </FormField>
      <label className="flex items-center gap-2 self-end text-sm font-medium">
        <input type="checkbox" {...register('consentToContact')} />
        Alumni setuju dihubungi
      </label>
      {consent && (
        <FormField id="alumnus-contact" label="Kontak" error={errors.contact?.message}>
          <Input id="alumnus-contact" aria-invalid={!!errors.contact} {...register('contact')} />
        </FormField>
      )}
    </FormCard>
  );
}

// Same rules as CreateCollaborationDto; `counterpart` is "p:<id>" or "a:<id>" so one select picks either.
const collaborationSchema = z.object({
  title: z.string().trim().min(3, 'Judul minimal 3 karakter').max(150),
  kind: z.enum(keys(COLLABORATION_KIND_LABEL)),
  counterpart: z.string().min(1, 'Pilih mitra atau alumni'),
  prokerId: z.string(),
  value: z.union([z.literal(''), z.coerce.number<string>().int('Nilai dalam rupiah bulat').min(0)]),
  endDate: z.string(),
});

/**
 * US-21.3: record or edit a collaboration. The counterpart is fixed once created.
 * shortcut: the pickers list the first 50 partners, alumni and proker; add a search when the books grow.
 */
export function CollaborationForm({
  current,
  onDone,
}: {
  current?: Collaboration;
  onDone: () => void;
}) {
  const save = useSave<object>('/collaborations', current?.id);
  const partners = usePartners({ page: 1, limit: 50 });
  const alumni = useAlumni({ page: 1, limit: 50 });
  const prokers = useProkers({ page: 1 });
  const { error, run } = useSubmit();
  const { register, handleSubmit, formState } = useForm({
    resolver: zodResolver(collaborationSchema),
    defaultValues: {
      title: current?.title ?? '',
      kind: current?.kind ?? 'SPONSORSHIP',
      counterpart: current
        ? current.partner
          ? `p:${current.partner.id}`
          : `a:${current.alumnus?.id}`
        : '',
      prokerId: current?.proker?.id ?? '',
      value: current?.value == null ? '' : String(current.value),
      endDate: current ? dayInput(current.endDate) : '',
    },
  });
  const errors = formState.errors;

  return (
    <FormCard
      title={current ? 'Ubah kerja sama' : 'Catat kerja sama'}
      error={error}
      busy={formState.isSubmitting}
      onCancel={onDone}
      onSubmit={() =>
        void handleSubmit((v) => {
          const [side, id] = v.counterpart.split(':');
          const body = {
            title: v.title,
            kind: v.kind,
            prokerId: orUndefined(v.prokerId),
            value: v.value === '' ? undefined : v.value,
            endDate: orUndefined(v.endDate),
            ...(!current && (side === 'p' ? { partnerId: id } : { alumnusId: id })),
          };
          return run(() => save.mutateAsync(body), onDone);
        })()
      }
    >
      <FormField id="collab-title" label="Judul" error={errors.title?.message}>
        <Input id="collab-title" aria-invalid={!!errors.title} {...register('title')} />
      </FormField>
      <FormField id="collab-kind" label="Jenis">
        <select id="collab-kind" className={selectClass} {...register('kind')}>
          {keys(COLLABORATION_KIND_LABEL).map((k) => (
            <option key={k} value={k}>
              {COLLABORATION_KIND_LABEL[k]}
            </option>
          ))}
        </select>
      </FormField>
      <FormField id="collab-counterpart" label="Dengan" error={errors.counterpart?.message}>
        <select
          id="collab-counterpart"
          className={selectClass}
          disabled={!!current}
          {...register('counterpart')}
        >
          <option value="">Pilih mitra atau alumni…</option>
          <optgroup label="Mitra">
            {partners.data?.data.map((p) => (
              <option key={p.id} value={`p:${p.id}`}>
                {p.name}
              </option>
            ))}
          </optgroup>
          <optgroup label="Alumni">
            {alumni.data?.data.map((a) => (
              <option key={a.id} value={`a:${a.id}`}>
                {a.name} ({a.batchYear})
              </option>
            ))}
          </optgroup>
        </select>
      </FormField>
      <FormField id="collab-proker" label="Proker (opsional)">
        <select id="collab-proker" className={selectClass} {...register('prokerId')}>
          <option value="">Tanpa proker</option>
          {prokers.data?.data.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </FormField>
      <FormField
        id="collab-value"
        label="Nilai dalam rupiah (opsional)"
        error={errors.value?.message}
      >
        <Input id="collab-value" inputMode="numeric" {...register('value')} />
      </FormField>
      <FormField id="collab-end" label="Berakhir (opsional)">
        <Input id="collab-end" type="date" {...register('endDate')} />
      </FormField>
    </FormCard>
  );
}

// Same rules as CreateRelationRequestDto.
const requestSchema = z.object({
  need: z.enum(keys(COLLABORATION_KIND_LABEL)),
  description: z.string().trim().min(10, 'Jelaskan kebutuhan minimal 10 karakter').max(2000),
  deadline: z.string().min(1, 'Pilih tenggat'),
});

/** US-21.4: the proker's Kadep/Sekdep asks EA for a relation. */
export function RelationRequestForm({
  prokerId,
  onDone,
}: {
  prokerId: string;
  onDone: () => void;
}) {
  const file = useFileRequest(prokerId);
  const { error, run } = useSubmit();
  const { register, handleSubmit, formState } = useForm({
    resolver: zodResolver(requestSchema),
    defaultValues: { need: 'PEMBICARA' as CollaborationKind, description: '', deadline: '' },
  });
  const errors = formState.errors;

  return (
    <FormCard
      title="Ajukan permintaan relasi"
      error={error}
      busy={formState.isSubmitting}
      onCancel={onDone}
      onSubmit={() => void handleSubmit((v) => run(() => file.mutateAsync(v), onDone))()}
    >
      <FormField id="request-need" label="Kebutuhan">
        <select id="request-need" className={selectClass} {...register('need')}>
          {keys(COLLABORATION_KIND_LABEL).map((k) => (
            <option key={k} value={k}>
              {COLLABORATION_KIND_LABEL[k]}
            </option>
          ))}
        </select>
      </FormField>
      <FormField id="request-deadline" label="Dibutuhkan sebelum" error={errors.deadline?.message}>
        <Input id="request-deadline" type="date" {...register('deadline')} />
      </FormField>
      <FormField id="request-description" label="Deskripsi" error={errors.description?.message}>
        <Input
          id="request-description"
          aria-invalid={!!errors.description}
          {...register('description')}
        />
      </FormField>
    </FormCard>
  );
}
