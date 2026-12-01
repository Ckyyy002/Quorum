import { useState } from 'react';
import { Pager } from '@/components/pager';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/features/auth/auth-context';
import { ErrorText, selectClass } from '@/features/org/org-forms';
import { formatDay } from '@/features/proker/labels';
import { cn } from '@/lib/utils';
import {
  ASPECT_LABEL,
  ASSESSMENT_STATUS_LABEL,
  gdpfErrorMessage,
  isPersonalia,
  KIND_LABEL,
  RELATION_LABEL,
  useAddAssignment,
  useAssessments,
  useAssignments,
  useCreateAssessment,
  useCreateIndicator,
  useCreateSubValue,
  useMembers,
  useRemoveAssignment,
  useSubValues,
  useUpdateIndicator,
  type Assessment,
  type GdpfAspect,
  type IndicatorKind,
  type Person,
  type RaterRelation,
  type SubValue,
} from './personalia-api';
import { AppreciationPanel } from './appreciation';
import { PersonPanel } from './person-panel';

const ASPECTS = Object.keys(ASPECT_LABEL) as GdpfAspect[];
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Jakarta' });
const personLabel = (p: Person) =>
  `${p.user.name} · ${p.biro?.name ?? p.department?.name ?? p.position}`;

/** US-24.1, 24.2: Biro Personalia's GDPF workspace: indicators, assessments and who rates whom. */
export function PersonaliaPage() {
  const { state } = useAuth();
  if (state.status !== 'authenticated') return null;
  if (!isPersonalia(state.user)) {
    return <ErrorText>Halaman ini hanya untuk Biro Personalia.</ErrorText>;
  }
  return (
    <section className="flex flex-col gap-8">
      <h1 className="text-3xl font-bold tracking-tight">Personalia GDPF</h1>
      <AssessmentsSection />
      <IndicatorsSection />
    </section>
  );
}

function IndicatorsSection() {
  const subValues = useSubValues();
  const create = useCreateSubValue();
  const [aspect, setAspect] = useState<GdpfAspect>('PENDIDIKAN');
  const [name, setName] = useState('');
  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-xl font-bold">Sub-nilai dan indikator</h2>
      <p className="text-sm text-muted-foreground">
        Terkunci selama ada penilaian yang sedang dibuka. Bobot adalah porsi indikator di dalam
        sub-nilainya.
      </p>
      {subValues.isError && <ErrorText>{gdpfErrorMessage(subValues.error)}</ErrorText>}
      {ASPECTS.map((a) => (
        <div key={a} className="flex flex-col gap-2">
          <h3 className="font-semibold">{ASPECT_LABEL[a]}</h3>
          {subValues.data
            ?.filter((s) => s.aspect === a)
            .map((s) => (
              <SubValueCard key={s.id} s={s} />
            ))}
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-4">
        <select
          aria-label="Aspek"
          className={cn(selectClass, 'w-auto')}
          value={aspect}
          onChange={(e) => setAspect(e.target.value as GdpfAspect)}
        >
          {ASPECTS.map((a) => (
            <option key={a} value={a}>
              {ASPECT_LABEL[a]}
            </option>
          ))}
        </select>
        <Input
          aria-label="Nama sub-nilai"
          placeholder="Nama sub-nilai baru"
          className="h-9 flex-[1_1_220px]"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <Button
          size="sm"
          disabled={create.isPending || name.trim().length < 3}
          onClick={() =>
            create.mutate({ aspect, name: name.trim() }, { onSuccess: () => setName('') })
          }
        >
          Tambah sub-nilai
        </Button>
        {create.isError && <ErrorText>{gdpfErrorMessage(create.error)}</ErrorText>}
      </div>
    </div>
  );
}

function SubValueCard({ s }: { s: SubValue }) {
  const create = useCreateIndicator();
  const update = useUpdateIndicator();
  const [label, setLabel] = useState('');
  const [kind, setKind] = useState<IndicatorKind>('SUBJECTIVE_360');
  const [weight, setWeight] = useState('20');
  const error = create.error ?? update.error;
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4 text-sm">
      <p className="font-semibold">{s.name}</p>
      <ul className="flex flex-col gap-1">
        {s.indicators.map((i) => (
          <li
            key={i.id}
            className={cn('flex flex-wrap items-center gap-2', !i.active && 'opacity-60')}
          >
            <span className="flex-1">{i.label}</span>
            <span className="text-muted-foreground">
              {KIND_LABEL[i.kind]} · bobot {i.weight}
            </span>
            <Button
              size="sm"
              variant="outline"
              disabled={update.isPending}
              onClick={() => update.mutate({ id: i.id, active: !i.active })}
            >
              {i.active ? 'Nonaktifkan' : 'Aktifkan'}
            </Button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label={`Indikator baru untuk ${s.name}`}
          placeholder="Indikator baru (min. 5 karakter)"
          className="h-9 flex-[1_1_220px]"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
        />
        <select
          aria-label="Jenis indikator"
          className={cn(selectClass, 'w-auto')}
          value={kind}
          onChange={(e) => setKind(e.target.value as IndicatorKind)}
        >
          {(Object.keys(KIND_LABEL) as IndicatorKind[]).map((k) => (
            <option key={k} value={k}>
              {KIND_LABEL[k]}
            </option>
          ))}
        </select>
        <Input
          aria-label="Bobot"
          type="number"
          min={1}
          max={100}
          className="h-9 w-20"
          value={weight}
          onChange={(e) => setWeight(e.target.value)}
        />
        <Button
          size="sm"
          disabled={
            create.isPending ||
            label.trim().length < 5 ||
            !(Number(weight) >= 1 && Number(weight) <= 100)
          }
          onClick={() =>
            create.mutate(
              { subValueId: s.id, label: label.trim(), kind, weight: Number(weight) },
              { onSuccess: () => setLabel('') },
            )
          }
        >
          Tambah
        </Button>
      </div>
      {error && <ErrorText>{gdpfErrorMessage(error)}</ErrorText>}
    </div>
  );
}

function AssessmentsSection() {
  const list = useAssessments();
  const create = useCreateAssessment();
  const [name, setName] = useState('');
  const [opensOn, setOpensOn] = useState(today());
  const [lastDay, setLastDay] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const current = list.data?.find((a) => a.id === selected) ?? list.data?.[0];
  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-xl font-bold">Penilaian semester</h2>
      <div className="flex flex-wrap items-end gap-2 rounded-xl border border-border bg-card p-4">
        <Input
          aria-label="Nama penilaian"
          placeholder="GDPF Semester Ganjil 2026"
          className="h-9 flex-[1_1_220px]"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <label className="flex flex-col text-xs text-muted-foreground">
          Dibuka
          <Input
            type="date"
            min={today()}
            className="h-9"
            value={opensOn}
            onChange={(e) => setOpensOn(e.target.value)}
          />
        </label>
        <label className="flex flex-col text-xs text-muted-foreground">
          Hari terakhir
          <Input
            type="date"
            min={opensOn}
            className="h-9"
            value={lastDay}
            onChange={(e) => setLastDay(e.target.value)}
          />
        </label>
        <Button
          size="sm"
          disabled={create.isPending || name.trim().length < 5 || !opensOn || !lastDay}
          onClick={() =>
            create.mutate({ name: name.trim(), opensOn, lastDay }, { onSuccess: () => setName('') })
          }
        >
          Buka penilaian
        </Button>
        <p className="w-full text-xs text-muted-foreground">
          Penilai dibuat otomatis dari struktur (atasan, rekan, bawahan) dan diberi tahu lewat
          email.
        </p>
        {create.isError && <ErrorText>{gdpfErrorMessage(create.error)}</ErrorText>}
      </div>
      {list.isError && <ErrorText>{gdpfErrorMessage(list.error)}</ErrorText>}
      <ul className="flex flex-col gap-2">
        {list.data?.map((a) => (
          <li key={a.id}>
            <button
              type="button"
              onClick={() => setSelected(a.id)}
              className={cn(
                'w-full rounded-xl border border-border bg-card p-3 text-left text-sm',
                current?.id === a.id && 'border-primary',
              )}
            >
              <span className="font-semibold">{a.name}</span> · {ASSESSMENT_STATUS_LABEL[a.status]}{' '}
              · {formatDay(a.opensAt)} –{' '}
              {formatDay(new Date(Date.parse(a.closesAt) - 86_400_000).toISOString())} ·{' '}
              {a.assignments} penugasan
            </button>
          </li>
        ))}
      </ul>
      {current && <AssignmentsPanel key={current.id} assessment={current} />}
      {current && <AppreciationPanel key={`a-${current.id}`} assessmentId={current.id} />}
    </div>
  );
}

/** US-24.2: who rates whom in one assessment; Personalia adds raters and removes those who have not answered. */
function AssignmentsPanel({ assessment }: { assessment: Assessment }) {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const list = useAssignments(assessment.id, { q: q.trim() || undefined, page });
  const remove = useRemoveAssignment();
  const closed = assessment.status === 'CLOSED';
  const [person, setPerson] = useState<Person | null>(null);
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border p-4">
      <h3 className="font-bold">Penugasan penilai: {assessment.name}</h3>
      <Input
        aria-label="Cari nama"
        placeholder="Cari nama penilai atau yang dinilai"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setPage(1);
        }}
      />
      <MemberPicker label="Buka data orang" value={person} onChange={setPerson} />
      {person && <PersonPanel assessmentId={assessment.id} membershipId={person.id} />}
      {!closed && <AddAssignment assessmentId={assessment.id} />}
      {(list.error ?? remove.error) && (
        <ErrorText>{gdpfErrorMessage(list.error ?? remove.error)}</ErrorText>
      )}
      <ul className="flex flex-col gap-1 text-sm">
        {list.data?.data.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center gap-2 border-b border-border py-1">
            <span className="flex-1">
              {a.rater ? a.rater.user.name : 'Disembunyikan'} →{' '}
              <button
                type="button"
                className="font-semibold text-primary hover:underline"
                onClick={() => setPerson(a.ratee)}
              >
                {a.ratee.user.name}
              </button>{' '}
              <span className="text-muted-foreground">
                ({RELATION_LABEL[a.relation]}){a.rated && ' · sudah mengisi'}
              </span>
            </span>
            {!closed && !a.rated && (
              <Button
                size="sm"
                variant="outline"
                disabled={remove.isPending}
                onClick={() => remove.mutate(a.id)}
              >
                Hapus
              </Button>
            )}
          </li>
        ))}
      </ul>
      <Pager meta={list.data?.meta} onPage={setPage} />
    </div>
  );
}

function MemberPicker({
  label,
  value,
  onChange,
}: {
  label: string;
  value: Person | null;
  onChange: (p: Person | null) => void;
}) {
  const [q, setQ] = useState('');
  const found = useMembers(q);
  if (value) {
    return (
      <span className="flex items-center gap-2 text-sm">
        {label}: <b>{personLabel(value)}</b>
        <Button size="sm" variant="outline" onClick={() => onChange(null)}>
          Ganti
        </Button>
      </span>
    );
  }
  return (
    <div className="flex flex-col gap-1">
      <Input
        aria-label={label}
        placeholder={`${label}: ketik min. 2 huruf nama`}
        className="h-9"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <ul className="flex flex-col text-sm">
        {found.data?.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              className="text-primary hover:underline"
              onClick={() => onChange(p)}
            >
              {personLabel(p)}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function AddAssignment({ assessmentId }: { assessmentId: string }) {
  const add = useAddAssignment(assessmentId);
  const [rater, setRater] = useState<Person | null>(null);
  const [ratee, setRatee] = useState<Person | null>(null);
  const [relation, setRelation] = useState<RaterRelation>('PEER');
  return (
    <div className="flex flex-col gap-2 rounded-lg bg-muted p-3">
      <p className="text-sm font-semibold">Tambah penilai</p>
      <MemberPicker label="Penilai" value={rater} onChange={setRater} />
      <MemberPicker label="Yang dinilai" value={ratee} onChange={setRatee} />
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Hubungan"
          className={cn(selectClass, 'w-auto')}
          value={relation}
          onChange={(e) => setRelation(e.target.value as RaterRelation)}
        >
          {(Object.keys(RELATION_LABEL) as RaterRelation[]).map((r) => (
            <option key={r} value={r}>
              {RELATION_LABEL[r]}
            </option>
          ))}
        </select>
        <Button
          size="sm"
          disabled={add.isPending || !rater || !ratee}
          onClick={() =>
            rater &&
            ratee &&
            add.mutate(
              { raterMembershipId: rater.id, rateeMembershipId: ratee.id, relation },
              { onSuccess: () => (setRater(null), setRatee(null)) },
            )
          }
        >
          Tambah
        </Button>
      </div>
      {add.isError && <ErrorText>{gdpfErrorMessage(add.error)}</ErrorText>}
    </div>
  );
}
