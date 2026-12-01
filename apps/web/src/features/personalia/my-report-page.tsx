import { ErrorText } from '@/features/org/org-forms';
import { formatDateTime, formatDay } from '@/features/proker/labels';
import { ScoreTable } from './person-panel';
import { gdpfErrorMessage, useMyReports } from './personalia-api';

/** US-24.7: my semester reports: scores, anonymous 360 comments and my 1-on-1 notes. */
export function MyReportPage() {
  const reports = useMyReports();
  return (
    <section className="flex flex-col gap-5">
      <h1 className="text-3xl font-bold tracking-tight">Laporanku</h1>
      {reports.isError && <ErrorText>{gdpfErrorMessage(reports.error)}</ErrorText>}
      {reports.data?.length === 0 && (
        <p className="text-sm text-muted-foreground">Belum ada laporan GDPF yang terbit untukmu.</p>
      )}
      {reports.data?.map((r) => (
        <div
          key={r.id}
          className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5 text-sm"
        >
          <h2 className="text-xl font-bold">{r.assessment.name}</h2>
          <p className="text-xs text-muted-foreground">Terbit {formatDateTime(r.publishedAt)}</p>
          <ScoreTable scores={r.scores} />
          <div>
            <p className="font-semibold">Komentar 360 (tanpa nama)</p>
            {r.comments.length === 0 ? (
              <p className="text-muted-foreground">Tidak ada komentar.</p>
            ) : (
              <ul className="list-disc pl-5">
                {r.comments.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <p className="font-semibold">Catatan 1-on-1</p>
            {r.oneOnOnes.map((o) => (
              <p key={o.id}>
                {formatDay(o.heldOn)} · {o.pic.user.name}: {o.summary}
                {o.followUp && ` Tindak lanjut: ${o.followUp}`}
              </p>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}
