import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Me } from '@/features/auth/auth-api';
import type { EvidenceFile } from '@/features/evidence/evidence';
import type { Paginated } from '@/features/org/org-api';
import { api, errorMessage } from '@/lib/api';

export type AspirationCategory =
  'AKADEMIK' | 'PERKULIAHAN' | 'FASILITAS' | 'ADMINISTRASI' | 'LAINNYA';
export type AspirationStatus = 'RECEIVED' | 'IN_PROGRESS' | 'FORWARDED' | 'RESOLVED' | 'REJECTED';

export const CATEGORY_LABEL: Record<AspirationCategory, string> = {
  AKADEMIK: 'Akademik',
  PERKULIAHAN: 'Perkuliahan',
  FASILITAS: 'Fasilitas',
  ADMINISTRASI: 'Administrasi',
  LAINNYA: 'Lainnya',
};

export const STATUS_LABEL: Record<AspirationStatus, string> = {
  RECEIVED: 'Diterima',
  IN_PROGRESS: 'Diproses',
  FORWARDED: 'Diteruskan',
  RESOLVED: 'Selesai',
  REJECTED: 'Ditolak',
};

/** Mirrors `canMove` in apps/api/src/aspiration/domain/aspiration.ts, only to fill the status select. */
export const NEXT_STATUSES: Record<AspirationStatus, AspirationStatus[]> = {
  RECEIVED: ['IN_PROGRESS', 'REJECTED'],
  IN_PROGRESS: ['FORWARDED', 'RESOLVED', 'REJECTED'],
  FORWARDED: ['RESOLVED'],
  RESOLVED: [],
  REJECTED: [],
};

// Same limit as the API's AspirationFileInterceptor; the API checks the content again.
export const MAX_ASPIRATION_BYTES = 5 * 1024 * 1024;

/** Same as the API's `aspiration:manage`: any functionary of Departemen SW. Only hides buttons. */
export const isSw = (user: Me) => user.membership?.department?.code === 'SW';

/** apps/api/src/aspiration/aspiration.repository.ts: PUBLIC_SELECT, plus what the author or SW sees. */
export interface Aspiration {
  id: string;
  category: AspirationCategory;
  title: string;
  body: string;
  status: AspirationStatus;
  createdAt: string;
  updatedAt: string;
  responses: {
    id: string;
    status: AspirationStatus;
    body: string;
    createdAt: string;
    responder?: { id: string; name: string };
  }[];
  trackingCode?: string;
  file?: EvidenceFile | null;
  author?: { id: string; name: string } | null;
  hiddenAt?: string | null;
  hiddenReason?: string | null;
}

export interface AspirationQuery {
  category?: AspirationCategory;
  status?: AspirationStatus;
  q?: string;
  page: number;
}

export interface AspirationStats {
  byCategory: Partial<Record<AspirationCategory, number>>;
  byStatus: Partial<Record<AspirationStatus, number>>;
}

export const useAspirations = (query: AspirationQuery, mine = false) =>
  useQuery({
    queryKey: ['aspiration', mine ? 'mine' : 'list', query],
    queryFn: async () =>
      (
        await api.get<Paginated<Aspiration>>(mine ? '/me/aspirations' : '/aspirations', {
          params: { ...query, limit: 10 },
        })
      ).data,
    placeholderData: keepPreviousData,
  });

export const useAspirationStats = () =>
  useQuery({
    queryKey: ['aspiration', 'stats'],
    queryFn: async () => (await api.get<AspirationStats>('/aspirations/stats')).data,
  });

export const useAspiration = (id: string) =>
  useQuery({
    queryKey: ['aspiration', 'detail', id],
    queryFn: async () => (await api.get<Aspiration>(`/aspirations/${id}`)).data,
  });

/** US-16.4: looked up only when the user submits a code, so `retry` would just repeat a 404. */
export const useTrackAspiration = (code: string | null) =>
  useQuery({
    queryKey: ['aspiration', 'track', code],
    queryFn: async () =>
      (await api.get<Aspiration>(`/aspirations/track/${encodeURIComponent(code ?? '')}`)).data,
    enabled: !!code,
    retry: false,
  });

export interface AspirationInput {
  category: AspirationCategory;
  title: string;
  body: string;
  anonymous: boolean;
  file?: File;
}

export const useSubmitAspiration = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: AspirationInput) => {
      const form = new FormData();
      form.append('category', input.category);
      form.append('title', input.title);
      form.append('body', input.body);
      form.append('anonymous', String(input.anonymous));
      if (input.file) form.append('file', input.file);
      return (await api.post<Aspiration>('/aspirations', form)).data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['aspiration'] }),
  });
};

export const useRespondAspiration = (id: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { status: AspirationStatus; body: string }) =>
      api.post(`/aspirations/${id}/responses`, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['aspiration'] }),
  });
};

export const useHideAspiration = (id: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (reason: string) => api.post(`/aspirations/${id}/hide`, { reason }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['aspiration'] }),
  });
};

export function aspirationErrorMessage(error: unknown): string {
  return errorMessage(error, {
    400: 'Data tidak valid. Judul minimal 5 karakter, isi minimal 20, tanggapan/alasan minimal 10, kode berbentuk ASP-XXXX-XXXX.',
    403: 'Hanya Mahasiswa TC terverifikasi yang bisa memakai aspirasi; menanggapi khusus Departemen SW.',
    404: 'Aspirasi tidak ditemukan, atau sudah disembunyikan.',
    409: 'Status ini tidak bisa dipilih lagi, atau aspirasi sudah berubah. Muat ulang halaman.',
    413: 'Lampiran lebih dari 5 MB.',
    429: 'Kamu sudah mengirim 3 aspirasi hari ini. Coba lagi besok.',
  });
}
