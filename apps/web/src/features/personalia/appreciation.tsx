import { Award } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ErrorText } from '@/features/org/org-forms';
import {
  CATEGORY_LABEL,
  gdpfErrorMessage,
  useConfirmAppreciation,
  useLatestAppreciation,
  useRanking,
  type AppreciationCategory,
  type Winner,
} from './personalia-api';

const CATEGORIES = Object.keys(CATEGORY_LABEL) as AppreciationCategory[];

function WinnerList({ winners }: { winners: Winner[] }) {
  return (
    <div className="flex flex-col gap-2 text-sm">
      {CATEGORIES.map((c) => {
        const inCategory = winners.filter((w) => w.category === c);
        if (inCategory.length === 0) return null;
        return (
          <div key={c}>
            <p className="font-semibold">{CATEGORY_LABEL[c]}</p>
            <ol className="list-decimal pl-5">
              {inCategory.map((w) => (
                <li key={w.membership.id}>
                  {w.membership.user.name}
                  <span className="text-muted-foreground">
                    {' '}
                    · {w.membership.biro?.name ?? w.membership.department?.name} ·{' '}
                    {w.overall.toFixed(2)}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        );
      })}
    </div>
  );
}

/** US-24.8 on /personalia: the ranking from published reports, confirmed by Personalia before it is announced. */
export function AppreciationPanel({ assessmentId }: { assessmentId: string }) {
  const ranking = useRanking(assessmentId);
  const confirm = useConfirmAppreciation(assessmentId);
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border p-4">
      <div className="flex items-center gap-2">
        <h3 className="font-bold">Apresiasi</h3>
        <Button
          size="sm"
          className="ml-auto"
          disabled={confirm.isPending || !ranking.data?.length}
          onClick={() => confirm.mutate()}
        >
          Konfirmasi dan umumkan
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Dihitung dari laporan yang sudah dipublish. Konfirmasi ulang mengganti pengumuman
        sebelumnya.
      </p>
      {(ranking.error ?? confirm.error) && (
        <ErrorText>{gdpfErrorMessage(ranking.error ?? confirm.error)}</ErrorText>
      )}
      {ranking.data?.length === 0 && (
        <p className="text-sm text-muted-foreground">Belum ada laporan yang bisa diranking.</p>
      )}
      {ranking.data && <WinnerList winners={ranking.data} />}
      {confirm.isSuccess && <p className="text-sm text-success">Pemenang diumumkan di beranda.</p>}
    </div>
  );
}

/** US-24.8: the confirmed winners on every functionary's home page; hidden until Personalia announces any. */
export function AppreciationCard() {
  const latest = useLatestAppreciation();
  const winners = latest.data ?? [];
  if (winners.length === 0) return null;
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5">
      <p className="flex items-center gap-2 text-lg font-bold">
        <Award className="size-5 text-primary" aria-hidden="true" /> Apresiasi{' '}
        {winners[0]?.assessment.name}
      </p>
      <WinnerList winners={winners} />
    </div>
  );
}
