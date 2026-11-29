import { useState } from 'react';
import { Link } from 'react-router';
import { Pager } from '@/components/pager';
import { useDocumentSearch } from '@/features/document/document-api';
import { DocumentStatusBadge } from '@/features/document/document-section';
import { ErrorText, selectClass } from '@/features/org/org-forms';
import { usePeriods } from '@/features/org/org-api';
import { formatDay } from '@/features/proker/labels';
import { ProkerTable } from '@/features/proker/progress-table';
import { useProkers } from '@/features/proker/proker-api';
import { cn } from '@/lib/utils';

/**
 * US-8.3: a past period's proker and ARCHIVED documents, read-only (G5). The API filters the documents
 * to ARCHIVED and refuses every write on a past period; this page only picks the period.
 */
export function ArchivePage() {
  const periods = usePeriods();
  const past = periods.data?.filter((p) => !p.isActive) ?? [];
  const [chosen, setChosen] = useState<string>();
  const periodId = chosen ?? past[0]?.id;
  const [prokerPage, setProkerPage] = useState(1);
  const [documentPage, setDocumentPage] = useState(1);
  // Without a past period there is nothing to ask for; `enabled` keeps the hooks unconditional.
  const prokers = useProkers({ periodId, page: prokerPage }, !!periodId);
  const documents = useDocumentSearch({ periodId, page: documentPage }, !!periodId);

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Arsip</h1>
          <p className="text-muted-foreground">
            Proker dan dokumen yang sudah diarsipkan dari periode sebelumnya. Hanya bisa dilihat.
          </p>
        </div>
        {past.length > 0 && (
          <select
            aria-label="Periode"
            className={cn(selectClass, 'w-auto')}
            value={periodId}
            onChange={(e) => {
              setChosen(e.target.value);
              setProkerPage(1);
              setDocumentPage(1);
            }}
          >
            {past.map((p) => (
              <option key={p.id} value={p.id}>
                Periode {p.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {periods.isSuccess && past.length === 0 && (
        <p className="text-sm text-muted-foreground">Belum ada periode sebelumnya.</p>
      )}

      {periodId && (
        <>
          <h2 className="text-xl font-bold">Proker</h2>
          {prokers.isError && <ErrorText>Gagal memuat proker.</ErrorText>}
          {prokers.data && <ProkerTable prokers={prokers.data.data} showDepartment />}
          <Pager meta={prokers.data?.meta} onPage={setProkerPage} />

          <h2 className="text-xl font-bold">Dokumen arsip</h2>
          {documents.isError && <ErrorText>Gagal memuat dokumen.</ErrorText>}
          {documents.data?.data.length === 0 && (
            <p className="text-sm text-muted-foreground">Tidak ada dokumen yang diarsipkan.</p>
          )}
          {!!documents.data?.data.length && (
            <ul className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card">
              {documents.data.data.map((d) => (
                <li key={d.id}>
                  <Link
                    to={`/dokumen/${d.id}`}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 hover:bg-muted/50"
                  >
                    <span className="font-semibold">{d.title}</span>
                    <span className="flex items-center gap-6 text-sm">
                      <span className="w-44 truncate">{d.proker.department.name}</span>
                      <span className="w-32 tabular-nums">{formatDay(d.proker.eventDate)}</span>
                      <DocumentStatusBadge status={d.status} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Pager meta={documents.data?.meta} onPage={setDocumentPage} />
        </>
      )}
    </section>
  );
}
