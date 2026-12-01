import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Me } from '@/features/auth/auth-api';
import type { EvidenceFile } from '@/features/evidence/evidence';
import type { Paginated } from '@/features/org/org-api';
import { api, errorMessage } from '@/lib/api';

export type PartnerKind = 'PERUSAHAAN' | 'KOMUNITAS' | 'ORMAWA' | 'INSTANSI' | 'MEDIA_PARTNER';
export type CollaborationKind = 'SPONSORSHIP' | 'MEDIA_PARTNER' | 'PEMBICARA' | 'KUNJUNGAN' | 'MOU';
export type CollaborationStatus = 'PENJAJAKAN' | 'NEGOSIASI' | 'DISEPAKATI' | 'SELESAI' | 'BATAL';
export type RequestStatus = 'DITERIMA' | 'DIPROSES' | 'TERPENUHI' | 'TIDAK_TERPENUHI';

export const PARTNER_KIND_LABEL: Record<PartnerKind, string> = {
  PERUSAHAAN: 'Perusahaan',
  KOMUNITAS: 'Komunitas',
  ORMAWA: 'Ormawa',
  INSTANSI: 'Instansi',
  MEDIA_PARTNER: 'Media partner',
};

export const COLLABORATION_KIND_LABEL: Record<CollaborationKind, string> = {
  SPONSORSHIP: 'Sponsorship',
  MEDIA_PARTNER: 'Media partner',
  PEMBICARA: 'Pembicara',
  KUNJUNGAN: 'Kunjungan',
  MOU: 'MoU',
};

export const COLLABORATION_STATUS_LABEL: Record<CollaborationStatus, string> = {
  PENJAJAKAN: 'Penjajakan',
  NEGOSIASI: 'Negosiasi',
  DISEPAKATI: 'Disepakati',
  SELESAI: 'Selesai',
  BATAL: 'Batal',
};

export const REQUEST_STATUS_LABEL: Record<RequestStatus, string> = {
  DITERIMA: 'Diterima',
  DIPROSES: 'Diproses',
  TERPENUHI: 'Terpenuhi',
  TIDAK_TERPENUHI: 'Tidak terpenuhi',
};

// Mirrors the status tables in apps/api/src/relations/domain/relations.ts, only to offer the right buttons.
export const COLLABORATION_NEXT: Record<CollaborationStatus, CollaborationStatus[]> = {
  PENJAJAKAN: ['NEGOSIASI', 'BATAL'],
  NEGOSIASI: ['DISEPAKATI', 'BATAL'],
  DISEPAKATI: ['SELESAI', 'BATAL'],
  SELESAI: [],
  BATAL: [],
};
export const REQUEST_NEXT: Record<RequestStatus, RequestStatus[]> = {
  DITERIMA: ['DIPROSES', 'TIDAK_TERPENUHI'],
  DIPROSES: ['TERPENUHI', 'TIDAK_TERPENUHI'],
  TERPENUHI: [],
  TIDAK_TERPENUHI: [],
};

export const MAX_MOU_BYTES = 10 * 1024 * 1024;

const BPH_GROUPS = ['KETUA', 'SEKJEN_BIDANG', 'SEKJEN_ADM', 'SEKJEN_KEU'];
/** Same as the API's `relations:manage`: any functionary of Departemen EA. Only hides buttons. */
export const isEa = (me: Me) => me.membership?.department?.code === 'EA';
/** Same as `relations:view`: EA and BPH read the books. */
export const seesRelations = (me: Me) =>
  isEa(me) || BPH_GROUPS.includes(me.membership?.roleGroup ?? '');

export interface Partner {
  id: string;
  name: string;
  kind: PartnerKind;
  contactPerson: string;
  notes: string | null;
}

export interface Alumnus {
  id: string;
  name: string;
  batchYear: number;
  company: string | null;
  position: string | null;
  field: string | null;
  consentToContact: boolean;
  contact: string | null;
}

export interface Collaboration {
  id: string;
  title: string;
  kind: CollaborationKind;
  status: CollaborationStatus;
  value: number | null;
  endDate: string | null;
  partner: { id: string; name: string } | null;
  alumnus: { id: string; name: string; batchYear: number } | null;
  proker: { id: string; name: string } | null;
  mou: EvidenceFile | null;
  endingSoon: boolean;
}

export interface RelationRequest {
  id: string;
  need: CollaborationKind;
  description: string;
  deadline: string;
  status: RequestStatus;
  response: string | null;
  createdAt: string;
  proker: { id: string; name: string; department: { code: string; name: string } };
  requester: { id: string; name: string };
  collaboration: { id: string; title: string } | null;
}

type Query = Record<string, string | number | boolean | undefined> & { page: number };

/** One list hook per book; `path` is the API collection. */
const useList = <T>(path: string, query: Query, enabled = true) =>
  useQuery({
    queryKey: ['relations', path, query],
    queryFn: async () =>
      (await api.get<Paginated<T>>(path, { params: { limit: 20, ...query } })).data,
    placeholderData: keepPreviousData,
    enabled,
  });

export const usePartners = (query: Query) => useList<Partner>('/partners', query);
export const useAlumni = (query: Query) => useList<Alumnus>('/alumni', query);
export const useCollaborations = (query: Query, enabled = true) =>
  useList<Collaboration>('/collaborations', query, enabled);
export const useRelationRequests = (query: Query) =>
  useList<RelationRequest>('/relation-requests', query);
export const useProkerRelationRequests = (prokerId: string, enabled: boolean) =>
  useList<RelationRequest>(`/prokers/${prokerId}/relation-requests`, { page: 1 }, enabled);

/** Any write to the EA books refreshes every relations list. */
const useWrite = <I>(fn: (input: I) => Promise<unknown>) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['relations'] }),
  });
};

/** Create (no id) or update (id) a record in one of the books. */
export const useSave = <I>(path: string, id?: string) =>
  useWrite((input: I) => (id ? api.patch(`${path}/${id}`, input) : api.post(path, input)));

export const useMoveCollaboration = (id: string) =>
  useWrite((status: CollaborationStatus) => api.post(`/collaborations/${id}/status`, { status }));

export const useUploadMou = (id: string) =>
  useWrite((file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api.put(`/collaborations/${id}/mou`, form);
  });

export const useMoveRequest = (id: string) =>
  useWrite((input: { status: RequestStatus; response?: string; collaborationId?: string }) =>
    api.post(`/relation-requests/${id}/status`, input),
  );

export const useFileRequest = (prokerId: string) =>
  useWrite((input: { need: CollaborationKind; description: string; deadline: string }) =>
    api.post(`/prokers/${prokerId}/relation-requests`, input),
  );

export function relationsErrorMessage(error: unknown): string {
  return errorMessage(error, {
    400: 'Data tidak valid. Kontak alumni hanya boleh disimpan dengan persetujuan; kerja sama butuh tepat satu mitra atau alumni; MoU harus PDF; tenggat tidak boleh lewat.',
    403: 'Data relasi hanya untuk Departemen EA dan BPH; permintaan relasi diajukan Kadep/Sekdep pemilik proker.',
    404: 'Data tidak ditemukan.',
    409: 'Nama mitra sudah dipakai, atau status sudah berubah. Muat ulang halaman.',
    413: 'File MoU lebih dari 10 MB.',
  });
}
