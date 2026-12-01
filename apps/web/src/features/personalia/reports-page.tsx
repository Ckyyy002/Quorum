import { useState } from 'react';
import { Pager } from '@/components/pager';
import { useAuth } from '@/features/auth/auth-context';
import { ErrorText, selectClass } from '@/features/org/org-forms';
import { formatDateTime } from '@/features/proker/labels';
import { cn } from '@/lib/utils';
import { ScoreTable } from './person-panel';
import { gdpfErrorMessage, readsReports, useAssessments, useReports } from './personalia-api';

/** US-24.6: published semester reports; Personalia sees all, a Kadep/Sekdep their department (API filters). */
export function ReportsPage() {
  const { state } = useAuth();
  const allowed = state.status === 'authenticated' && readsReports(state.user);
  const assessments = useAssessments();
  const [chosen, setChosen] = useState('');
  const [page, setPage] = useState(1);
  const assessmentId = chosen || assessments.data?.[0]?.id || '';
  const reports = useReports(assessmentId, page);
  const [open, setOpen] = useState<string | null>(null);

  if (!allowed) {
    return <ErrorText>Laporan GDPF hanya untuk Biro Personalia dan Kadep/Sekdep.</ErrorText>;
  }
  return (
    <section className="flex flex-col gap-5">
      <h1 className="text-3xl font-bold tracking-tight">Laporan GDPF</h1>
      <select
        aria-label="Penilaian"
        className={cn(selectClass, 'w-auto')}
        value={assessmentId}
        onChange={(e) => {
          setChosen(e.target.value);
          setPage(1);
        }}
      >
        {assessments.data?.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name}
          </option>
        ))}
      </select>
      {(assessments.error ?? reports.error) && (
        <ErrorText>{gdpfErrorMessage(assessments.error ?? reports.error)}</ErrorText>
      )}
      {reports.data?.data.length === 0 && (
        <p className="text-sm text-muted-foreground">Belum ada laporan yang dipublish.</p>
      )}
      <ul className="flex flex-col gap-2">
        {reports.data?.data.map((r) => (
          <li key={r.id} className="rounded-xl border border-border bg-card p-4 text-sm">
            <button
              type="button"
              className="flex w-full flex-wrap items-center gap-2 text-left"
              onClick={() => setOpen(open === r.id ? null : r.id)}
            >
              <span className="font-semibold">{r.membership.user.name}</span>
              <span className="text-muted-foreground">
                {r.membership.biro?.name ?? r.membership.department?.name} · dipublish{' '}
                {formatDateTime(r.publishedAt)}
              </span>
              <span className="ml-auto font-bold">{r.overall?.toFixed(2) ?? '–'}</span>
            </button>
            {open === r.id && <ScoreTable scores={r.scores} />}
          </li>
        ))}
      </ul>
      <Pager meta={reports.data?.meta} onPage={setPage} />
    </section>
  );
}
