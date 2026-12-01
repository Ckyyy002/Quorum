import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ErrorText, selectClass } from '@/features/org/org-forms';
import { formatDateTime, formatDay } from '@/features/proker/labels';
import { cn } from '@/lib/utils';
import {
  gdpfErrorMessage,
  useAddOneOnOne,
  usePersonView,
  usePublishReport,
  useSaveObjectiveScores,
  useSubValues,
  type ReportScores,
} from './personalia-api';
import { ASPECT_LABEL } from './personalia-api';

const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Jakarta' });

/** US-24.4–24.6 for one person: Quorum's supporting data, objective scores, 1-on-1s and the report. */
export function PersonPanel({
  assessmentId,
  membershipId,
}: {
  assessmentId: string;
  membershipId: string;
}) {
  const view = usePersonView(assessmentId, membershipId);
  const publish = usePublishReport(assessmentId, membershipId);
  const v = view.data;
  if (view.isError) return <ErrorText>{gdpfErrorMessage(view.error)}</ErrorText>;
  if (!v) return null;
  const e = v.evidence;
  return (
    <div className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4 text-sm">
      <h3 className="text-lg font-bold">{v.person.user.name}</h3>
      <div>
        <p className="font-semibold">
          Data Quorum ({formatDay(e.from)} – sebelum {formatDay(e.until)})
        </p>
        <ul className="list-disc pl-5 text-muted-foreground">
          <li>
            Kehadiran rapat: {e.attendance.percent ?? '–'}% ({e.attendance.present} hadir dari{' '}
            {e.attendance.invited} undangan, {e.attendance.excused} izin)
          </li>
          <li>
            Tugas tepat waktu: {e.tasks.onTime} dari {e.tasks.due}
          </li>
          <li>Checklist terlambat (sebagai PIC): {e.lateChecklistItems}</li>
          <li>Langkah dokumen terlambat: {e.lateDocumentSteps}</li>
        </ul>
      </div>
      <ObjectiveForm
        assessmentId={assessmentId}
        membershipId={membershipId}
        saved={v.objectiveScores}
      />
      <div className="flex flex-col gap-2">
        <p className="font-semibold">Catatan 1-on-1</p>
        {v.oneOnOnes.length === 0 && <p className="text-muted-foreground">Belum ada.</p>}
        {v.oneOnOnes.map((o) => (
          <p key={o.id} className="rounded-lg bg-muted p-2">
            {formatDay(o.heldOn)} · {o.pic.user.name}: {o.summary}
            {o.followUp && ` Tindak lanjut: ${o.followUp}`}
          </p>
        ))}
        <OneOnOneForm assessmentId={assessmentId} membershipId={membershipId} />
      </div>
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <p className="font-semibold">Laporan semester</p>
          <Button
            size="sm"
            disabled={publish.isPending || v.oneOnOnes.length === 0}
            onClick={() => publish.mutate()}
          >
            {v.report ? 'Publish ulang' : 'Publish'}
          </Button>
        </div>
        {v.oneOnOnes.length === 0 && (
          <p className="text-xs text-muted-foreground">Catat 1-on-1 dulu sebelum publish.</p>
        )}
        {publish.isError && <ErrorText>{gdpfErrorMessage(publish.error)}</ErrorText>}
        {v.report && (
          <>
            <p className="text-xs text-muted-foreground">
              Dipublish {formatDateTime(v.report.publishedAt)}
            </p>
            <ScoreTable scores={v.report.scores} />
          </>
        )}
      </div>
    </div>
  );
}

/** Scores per aspect and sub-value; never a single rater's score (the API does not send one). */
export function ScoreTable({ scores }: { scores: ReportScores }) {
  const show = (n: number | null) => (n === null ? '–' : n.toFixed(2));
  return (
    <table className="w-full text-sm">
      <tbody>
        {scores.aspects.map((a) => (
          <tr key={a.aspect} className="border-b border-border align-top">
            <th className="py-1 pr-3 text-left">
              {ASPECT_LABEL[a.aspect]} <span className="font-normal">({show(a.score)})</span>
            </th>
            <td className="py-1 text-muted-foreground">
              {a.subValues.map((s) => `${s.name}: ${show(s.score)}`).join(' · ') || '–'}
            </td>
          </tr>
        ))}
        <tr>
          <th className="py-1 pr-3 text-left">Nilai akhir</th>
          <td className="py-1 font-bold">{show(scores.overall)}</td>
        </tr>
      </tbody>
    </table>
  );
}

function ObjectiveForm({
  assessmentId,
  membershipId,
  saved,
}: {
  assessmentId: string;
  membershipId: string;
  saved: { indicatorId: string; score: number }[];
}) {
  const subValues = useSubValues();
  const save = useSaveObjectiveScores(assessmentId, membershipId);
  const objective =
    subValues.data?.flatMap((s) =>
      s.indicators
        .filter((i) => i.kind === 'OBJECTIVE' && i.active)
        .map((i) => ({ ...i, subValue: s.name })),
    ) ?? [];
  const [scores, setScores] = useState<Record<string, string>>(() =>
    Object.fromEntries(saved.map((s) => [s.indicatorId, String(s.score)])),
  );
  const filled = objective.filter((i) => scores[i.id]);
  if (objective.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <p className="font-semibold">Skor objektif</p>
      {objective.map((i) => (
        <label key={i.id} className="flex flex-wrap items-center gap-2">
          <span className="flex-[1_1_240px]">
            {i.label} <span className="text-muted-foreground">({i.subValue})</span>
          </span>
          <select
            className={cn(selectClass, 'w-auto')}
            value={scores[i.id] ?? ''}
            onChange={(e) => setScores({ ...scores, [i.id]: e.target.value })}
          >
            <option value="">Belum dinilai</option>
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      ))}
      <div>
        <Button
          size="sm"
          disabled={save.isPending || filled.length === 0}
          onClick={() =>
            save.mutate(filled.map((i) => ({ indicatorId: i.id, score: Number(scores[i.id]) })))
          }
        >
          Simpan skor objektif
        </Button>
      </div>
      {save.isError && <ErrorText>{gdpfErrorMessage(save.error)}</ErrorText>}
      {save.isSuccess && <p className="text-success">Tersimpan.</p>}
    </div>
  );
}

function OneOnOneForm({
  assessmentId,
  membershipId,
}: {
  assessmentId: string;
  membershipId: string;
}) {
  const add = useAddOneOnOne(assessmentId, membershipId);
  const [heldOn, setHeldOn] = useState(today());
  const [summary, setSummary] = useState('');
  const [followUp, setFollowUp] = useState('');
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input
        aria-label="Tanggal 1-on-1"
        type="date"
        max={today()}
        className="h-9 w-auto"
        value={heldOn}
        onChange={(e) => setHeldOn(e.target.value)}
      />
      <Input
        aria-label="Ringkasan"
        placeholder="Ringkasan (min. 10 karakter)"
        className="h-9 flex-[1_1_240px]"
        value={summary}
        onChange={(e) => setSummary(e.target.value)}
      />
      <Input
        aria-label="Tindak lanjut"
        placeholder="Tindak lanjut (opsional)"
        className="h-9 flex-[1_1_200px]"
        value={followUp}
        onChange={(e) => setFollowUp(e.target.value)}
      />
      <Button
        size="sm"
        disabled={add.isPending || summary.trim().length < 10 || !heldOn}
        onClick={() =>
          add.mutate(
            { heldOn, summary: summary.trim(), followUp: followUp.trim() || undefined },
            { onSuccess: () => (setSummary(''), setFollowUp('')) },
          )
        }
      >
        Catat 1-on-1
      </Button>
      {add.isError && <ErrorText>{gdpfErrorMessage(add.error)}</ErrorText>}
    </div>
  );
}
