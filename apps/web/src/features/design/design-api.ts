import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Me } from '@/features/auth/auth-api';
import type { EvidenceFile } from '@/features/evidence/evidence';
import type { Paginated } from '@/features/org/org-api';
import { api, errorMessage } from '@/lib/api';

export type DesignKind = 'FEED' | 'STORY' | 'BANNER' | 'VIDEO' | 'LAINNYA';
export type DesignStatus =
  'SUBMITTED' | 'ACCEPTED' | 'IN_PROGRESS' | 'AWAITING_APPROVAL' | 'REVISION' | 'DONE' | 'REJECTED';

export const KIND_LABEL: Record<DesignKind, string> = {
  FEED: 'Feed',
  STORY: 'Story',
  BANNER: 'Banner',
  VIDEO: 'Video',
  LAINNYA: 'Lainnya',
};

export const STATUS_LABEL: Record<DesignStatus, string> = {
  SUBMITTED: 'Diajukan',
  ACCEPTED: 'Diterima',
  IN_PROGRESS: 'Dikerjakan',
  AWAITING_APPROVAL: 'Menunggu persetujuan',
  REVISION: 'Revisi',
  DONE: 'Selesai',
  REJECTED: 'Ditolak',
};

/** The button text for moving to a status. */
export const MOVE_LABEL: Record<DesignStatus, string> = {
  SUBMITTED: 'Ajukan',
  ACCEPTED: 'Terima',
  IN_PROGRESS: 'Mulai kerjakan',
  AWAITING_APPROVAL: 'Kirim untuk disetujui',
  REVISION: 'Minta revisi',
  DONE: 'Setujui desain',
  REJECTED: 'Tolak',
};

/** US-23.2: CMI uploads while working on a request (mirrors RESULT_STATUSES on the API). */
export const RESULT_STATUSES: DesignStatus[] = ['ACCEPTED', 'IN_PROGRESS', 'REVISION'];
export const MAX_DESIGN_BYTES = 10 * 1024 * 1024;

/** Same as `design:process`: Biro Creative Design and the Kadep/Sekdep CMI. Only hides buttons. */
export const isCreativeDesign = (me: Me) =>
  me.membership?.department?.code === 'CMI' &&
  (me.membership.biro?.code === 'CREATIVE_DESIGN' || me.membership.roleGroup === 'DEPT_LEAD');

/** apps/api/src/design/design.repository.ts REQUEST_SELECT plus the viewer's next moves. */
export interface DesignRequest {
  id: string;
  kind: DesignKind;
  brief: string;
  size: string;
  deadline: string;
  status: DesignStatus;
  revisions: number;
  note: string | null;
  resultLink: string | null;
  createdAt: string;
  briefFile: EvidenceFile | null;
  resultFile: EvidenceFile | null;
  proker: { id: string; name: string; department: { id: string; name: string } };
  requester: { id: string; name: string };
  designer: { id: string; user: { name: string } } | null;
  nextMoves: DesignStatus[];
}

type Query = { status?: DesignStatus; q?: string; page: number };

const useList = (key: string, path: string, query: Query, enabled = true) =>
  useQuery({
    queryKey: ['design', key, path, query],
    queryFn: async () =>
      (await api.get<Paginated<DesignRequest>>(path, { params: { ...query, limit: 20 } })).data,
    placeholderData: keepPreviousData,
    enabled,
  });

export const useQueue = (query: Query, enabled: boolean) =>
  useList('queue', '/design-requests', query, enabled);
export const useMyRequests = (query: Query) => useList('mine', '/me/design-requests', query);
export const useProkerRequests = (prokerId: string, enabled: boolean) =>
  useList('proker', `/prokers/${prokerId}/design-requests`, { page: 1 }, enabled);

export const useDesignRequest = (id: string) =>
  useQuery({
    queryKey: ['design', 'detail', id],
    queryFn: async () => (await api.get<DesignRequest>(`/design-requests/${id}`)).data,
  });

export const useDesigners = (enabled: boolean) =>
  useQuery({
    queryKey: ['design', 'designers'],
    queryFn: async () =>
      (await api.get<{ id: string; user: { name: string } }[]>('/design-designers')).data,
    enabled,
  });

const useDesignMutation = <I>(fn: (input: I) => Promise<unknown>) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['design'] }),
  });
};

export interface RequestInput {
  kind: DesignKind;
  brief: string;
  size: string;
  deadline: string;
  file?: File;
}

export const useAskDesign = (prokerId: string) =>
  useDesignMutation(({ file, ...fields }: RequestInput) => {
    const body = new FormData();
    for (const [key, value] of Object.entries(fields)) body.append(key, value);
    if (file) body.append('file', file);
    return api.post(`/prokers/${prokerId}/design-requests`, body);
  });

export const useMoveDesign = (id: string) =>
  useDesignMutation(
    (input: { status: DesignStatus; note?: string; designerMembershipId?: string }) =>
      api.post(`/design-requests/${id}/status`, input),
  );

export const useUploadResult = (id: string) =>
  useDesignMutation((input: { file?: File; resultLink?: string }) => {
    const body = new FormData();
    if (input.file) body.append('file', input.file);
    if (input.resultLink) body.append('resultLink', input.resultLink);
    return api.put(`/design-requests/${id}/result`, body);
  });

export function designErrorMessage(error: unknown): string {
  return errorMessage(error, {
    400: 'Data tidak valid: tenggat minimal 3 hari lagi, pilih desainer untuk menerima, alasan/catatan minimal 10 karakter, atau file tidak didukung.',
    403: 'Langkah ini milik pihak lain, atau hanya untuk PIC/Kabiro/Kadep proker dan Biro Creative Design.',
    404: 'Permintaan desain atau proker tidak ditemukan.',
    409: 'Tidak bisa diproses: langkah tidak tersedia, hasil desain belum diunggah, revisi sudah 2 kali, atau status sudah berubah. Muat ulang.',
    413: 'File lebih dari 10 MB.',
  });
}
