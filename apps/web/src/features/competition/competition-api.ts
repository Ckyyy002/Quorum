import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Me } from '@/features/auth/auth-api';
import type { EvidenceFile } from '@/features/evidence/evidence';
import type { Paginated } from '@/features/org/org-api';
import { api, errorMessage } from '@/lib/api';

export type CompetitionCategory =
  'CP' | 'CTF' | 'UIUX' | 'DATA' | 'BUSINESS_PLAN' | 'KARYA_TULIS' | 'LAINNYA';
export type CompetitionLevel = 'NASIONAL' | 'INTERNASIONAL';
export type CompetitionStatus = 'OPEN' | 'CLOSED';

export const CATEGORY_LABEL: Record<CompetitionCategory, string> = {
  CP: 'Competitive Programming',
  CTF: 'CTF',
  UIUX: 'UI/UX',
  DATA: 'Data',
  BUSINESS_PLAN: 'Business Plan',
  KARYA_TULIS: 'Karya Tulis',
  LAINNYA: 'Lainnya',
};

export const LEVEL_LABEL: Record<CompetitionLevel, string> = {
  NASIONAL: 'Nasional',
  INTERNASIONAL: 'Internasional',
};

export const STATUS_LABEL: Record<CompetitionStatus, string> = {
  OPEN: 'Buka',
  CLOSED: 'Tutup',
};

// Same limit and types as the API's PosterFileInterceptor / POSTER_FILES; the API checks the content again.
export const MAX_POSTER_BYTES = 2 * 1024 * 1024;
export const POSTER_ACCEPT = '.jpg,.jpeg,.png,.webp';

/** Same as the API's `competition:manage`: any functionary of Departemen RT. Only hides buttons. */
export const isRt = (user: Me) => user.membership?.department?.code === 'RT';

/** apps/api/src/competition/competition.repository.ts (SELECT) plus the derived status. */
export interface Competition {
  id: string;
  name: string;
  organizer: string;
  category: CompetitionCategory;
  level: CompetitionLevel;
  registrationDeadline: string;
  fee: number;
  link: string;
  archivedAt: string | null;
  poster: EvidenceFile | null;
  status: CompetitionStatus;
}

export interface CompetitionQuery {
  category?: CompetitionCategory;
  level?: CompetitionLevel;
  status?: CompetitionStatus;
  deadlineFrom?: string;
  deadlineTo?: string;
  q?: string;
  page: number;
}

export const useCompetitions = (query: CompetitionQuery, limit = 12) =>
  useQuery({
    queryKey: ['competition', 'list', query, limit],
    queryFn: async () =>
      (await api.get<Paginated<Competition>>('/competitions', { params: { ...query, limit } }))
        .data,
    placeholderData: keepPreviousData,
  });

export const useCompetition = (id: string) =>
  useQuery({
    queryKey: ['competition', 'detail', id],
    queryFn: async () => (await api.get<Competition>(`/competitions/${id}`)).data,
  });

/** The poster needs the access token, so it is fetched as a blob and shown through an object URL. */
export const usePosterUrl = (id: string, posterId: string | undefined) =>
  useQuery({
    queryKey: ['competition', 'poster', id, posterId],
    queryFn: async () =>
      URL.createObjectURL(
        (await api.get<Blob>(`/competitions/${id}/poster`, { responseType: 'blob' })).data,
      ),
    enabled: !!posterId,
    staleTime: Infinity,
  }).data;

export interface CompetitionInput {
  name: string;
  organizer: string;
  category: CompetitionCategory;
  level: CompetitionLevel;
  registrationDeadline: string;
  fee: number;
  link: string;
  poster?: File;
}

function competitionForm(input: CompetitionInput): FormData {
  const form = new FormData();
  const { poster, ...fields } = input;
  for (const [key, value] of Object.entries(fields)) form.append(key, String(value));
  if (poster) form.append('file', poster);
  return form;
}

export const useSaveCompetition = (id?: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: CompetitionInput) => {
      const form = competitionForm(input);
      const res = id
        ? await api.patch<Competition>(`/competitions/${id}`, form)
        : await api.post<Competition>('/competitions', form);
      return res.data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['competition'] }),
  });
};

export const useArchiveCompetition = (id: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.post(`/competitions/${id}/archive`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['competition'] }),
  });
};

export function competitionErrorMessage(error: unknown): string {
  return errorMessage(error, {
    400: 'Data tidak valid. Batas pendaftaran tidak boleh lewat, link harus http(s), poster harus JPG, PNG, atau WebP.',
    403: 'Hanya Mahasiswa TC terverifikasi yang bisa melihat lomba; mengelola khusus Departemen RT.',
    404: 'Lomba tidak ditemukan.',
    409: 'Lomba ini sudah diarsipkan.',
    413: 'Poster lebih dari 2 MB.',
  });
}
