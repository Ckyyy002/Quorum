import { useState } from 'react';
import { Pager } from '@/components/pager';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { Me } from '@/features/auth/auth-api';
import { downloadEvidence } from '@/features/evidence/evidence';
import { ErrorText } from '@/features/org/org-forms';
import { formatDateTime } from '@/features/proker/labels';
import type { ProkerDetail } from '@/features/proker/proker-api';
import {
  MAX_PHOTO_BYTES,
  publicationErrorMessage,
  seesDocumentation,
  useAddDocumentation,
  useDocumentation,
} from './publication-api';

/**
 * US-23.5 on the proker page: photos and video links, read by the department, CMI and BPH; uploaded by CMI and
 * the department while the period is active (`documentation:manage`).
 */
export function DocumentationSection({ proker, me }: { proker: ProkerDetail; me: Me }) {
  const visible = seesDocumentation(me, proker.department.id);
  const [page, setPage] = useState(1);
  const list = useDocumentation(proker.id, page, visible);
  const canAdd =
    proker.department.period.isActive &&
    (me.membership?.department?.code === 'CMI' ||
      me.membership?.department?.id === proker.department.id);
  if (!visible) return null;

  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-xl font-bold">Dokumentasi</h2>
      {canAdd && <AddDocumentation prokerId={proker.id} />}
      {list.isError && <ErrorText>{publicationErrorMessage(list.error)}</ErrorText>}
      {list.data?.data.length === 0 && (
        <p className="text-sm text-muted-foreground">Belum ada dokumentasi.</p>
      )}
      <ul className="flex flex-col gap-2">
        {list.data?.data.map((d) => (
          <li
            key={d.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card p-3 text-sm"
          >
            <span>
              <span className="font-semibold">{d.title}</span>
              <span className="text-muted-foreground">
                {' '}
                · {d.uploadedBy.name} · {formatDateTime(d.createdAt)}
              </span>
            </span>
            {d.file && (
              <button
                type="button"
                className="font-semibold text-primary hover:underline"
                onClick={() =>
                  void downloadEvidence(`/documentation/${d.id}/file`, d.file!.originalName)
                }
              >
                Unduh foto
              </button>
            )}
            {d.videoLink && (
              <a
                href={d.videoLink}
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-primary hover:underline"
              >
                Buka video
              </a>
            )}
          </li>
        ))}
      </ul>
      <Pager meta={list.data?.meta} onPage={setPage} />
    </div>
  );
}

/** One photo (JPG/PNG ≤ 10 MB) or one video link per item, as the API takes it. */
function AddDocumentation({ prokerId }: { prokerId: string }) {
  const add = useAddDocumentation(prokerId);
  const [title, setTitle] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [link, setLink] = useState('');
  const tooBig = !!file && file.size > MAX_PHOTO_BYTES;
  const oneMedia = !!file !== !!link.trim();
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label="Judul dokumentasi"
          placeholder="Judul (min. 3 karakter)"
          className="h-9 flex-[1_1_200px]"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <input
          type="file"
          accept="image/jpeg,image/png"
          aria-label="Foto (JPG/PNG)"
          className="text-sm"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
        <Input
          aria-label="Link video"
          placeholder="atau link video (https://…)"
          className="h-9 flex-[1_1_200px]"
          value={link}
          onChange={(e) => setLink(e.target.value)}
        />
        <Button
          size="sm"
          disabled={add.isPending || tooBig || !oneMedia || title.trim().length < 3}
          onClick={() =>
            add.mutate(
              { title: title.trim(), file: file ?? undefined, videoLink: link.trim() || undefined },
              { onSuccess: () => (setTitle(''), setLink('')) },
            )
          }
        >
          Tambah
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">Isi foto atau link video, salah satu saja.</p>
      {tooBig && <ErrorText>Foto lebih dari 10 MB.</ErrorText>}
      {add.isError && <ErrorText>{publicationErrorMessage(add.error)}</ErrorText>}
    </div>
  );
}
