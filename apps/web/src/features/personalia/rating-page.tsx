import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ErrorText, selectClass } from '@/features/org/org-forms';
import { formatDay } from '@/features/proker/labels';
import { cn } from '@/lib/utils';
import {
  ASSESSMENT_STATUS_LABEL,
  gdpfErrorMessage,
  RELATION_LABEL,
  useMyAssignments,
  useMyOneOnOnes,
  useSaveRatings,
  useSubValues,
  type Indicator,
  type MyAssignment,
} from './personalia-api';

/** US-24.3: the people I rate, one form each with every active 360 indicator (scores 1–5). */
export function RatingPage() {
  const mine = useMyAssignments();
  const subValues = useSubValues();
  const indicators =
    subValues.data?.flatMap((s) =>
      s.indicators
        .filter((i) => i.kind === 'SUBJECTIVE_360' && i.active)
        .map((i) => ({ ...i, subValue: s.name })),
    ) ?? [];
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <section className="flex flex-col gap-5">
      <h1 className="text-3xl font-bold tracking-tight">Penilaian GDPF</h1>
      <p className="text-sm text-muted-foreground">
        Identitasmu sebagai penilai tidak pernah ditunjukkan kepada yang dinilai.
      </p>
      {(mine.error ?? subValues.error) && (
        <ErrorText>{gdpfErrorMessage(mine.error ?? subValues.error)}</ErrorText>
      )}
      {mine.data?.length === 0 && (
        <p className="text-sm text-muted-foreground">Tidak ada penilaian yang perlu kamu isi.</p>
      )}
      <ul className="flex flex-col gap-2">
        {mine.data?.map((a) => (
          <li
            key={a.id}
            className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4 text-sm"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{a.ratee.user.name}</span>
              <span className="text-muted-foreground">
                {RELATION_LABEL[a.relation]} · {a.assessment.name} ·{' '}
                {ASSESSMENT_STATUS_LABEL[a.assessment.status]} sejak{' '}
                {formatDay(a.assessment.opensAt)}
              </span>
              <span
                className={cn(
                  'text-xs',
                  a.ratings.length > 0 ? 'text-success' : 'text-muted-foreground',
                )}
              >
                {a.ratings.length > 0 ? 'Sudah diisi' : 'Belum diisi'}
              </span>
              {a.assessment.status === 'OPEN' && (
                <Button
                  size="sm"
                  variant="outline"
                  className="ml-auto"
                  onClick={() => setOpenId(openId === a.id ? null : a.id)}
                >
                  {openId === a.id ? 'Tutup' : a.ratings.length > 0 ? 'Ubah nilai' : 'Isi nilai'}
                </Button>
              )}
            </div>
            {openId === a.id && (
              <RatingForm a={a} indicators={indicators} onDone={() => setOpenId(null)} />
            )}
          </li>
        ))}
      </ul>
      <MyOneOnOnes />
    </section>
  );
}

/** US-24.5: my own 1-on-1 notes; only Biro Personalia and I can read them. */
function MyOneOnOnes() {
  const notes = useMyOneOnOnes();
  if (!notes.data?.length) return null;
  return (
    <div className="flex flex-col gap-2">
      <h2 className="text-xl font-bold">Catatan 1-on-1-ku</h2>
      {notes.data.map((o) => (
        <p key={o.id} className="rounded-xl border border-border bg-card p-3 text-sm">
          <span className="font-semibold">
            {formatDay(o.heldOn)} · {o.assessment.name} · {o.pic.user.name}
          </span>
          <br />
          {o.summary}
          {o.followUp && (
            <>
              <br />
              Tindak lanjut: {o.followUp}
            </>
          )}
        </p>
      ))}
    </div>
  );
}

function RatingForm({
  a,
  indicators,
  onDone,
}: {
  a: MyAssignment;
  indicators: (Indicator & { subValue: string })[];
  onDone: () => void;
}) {
  const save = useSaveRatings(a.id);
  const earlier = new Map(a.ratings.map((r) => [r.indicatorId, r]));
  const [scores, setScores] = useState<Record<string, string>>(() =>
    Object.fromEntries(indicators.map((i) => [i.id, String(earlier.get(i.id)?.score ?? '')])),
  );
  const [comments, setComments] = useState<Record<string, string>>(() =>
    Object.fromEntries(indicators.map((i) => [i.id, earlier.get(i.id)?.comment ?? ''])),
  );
  const complete = indicators.every((i) => scores[i.id]);
  return (
    <div className="flex flex-col gap-3">
      {indicators.map((i) => (
        <div key={i.id} className="flex flex-wrap items-center gap-2">
          <span className="flex-[1_1_240px]">
            {i.label} <span className="text-muted-foreground">({i.subValue})</span>
          </span>
          <select
            aria-label={`Nilai ${i.label}`}
            className={cn(selectClass, 'w-auto')}
            value={scores[i.id]}
            onChange={(e) => setScores({ ...scores, [i.id]: e.target.value })}
          >
            <option value="">Nilai…</option>
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          <Input
            aria-label={`Komentar ${i.label}`}
            placeholder="Komentar (opsional)"
            className="h-9 flex-[1_1_200px]"
            value={comments[i.id]}
            onChange={(e) => setComments({ ...comments, [i.id]: e.target.value })}
          />
        </div>
      ))}
      <div>
        <Button
          size="sm"
          disabled={save.isPending || !complete}
          onClick={() =>
            save.mutate(
              indicators.map((i) => ({
                indicatorId: i.id,
                score: Number(scores[i.id]),
                comment: comments[i.id]?.trim() || undefined,
              })),
              { onSuccess: onDone },
            )
          }
        >
          Simpan nilai
        </Button>
      </div>
      {save.isError && <ErrorText>{gdpfErrorMessage(save.error)}</ErrorText>}
    </div>
  );
}
