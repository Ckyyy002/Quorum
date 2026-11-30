import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Me } from '@/features/auth/auth-api';
import type { EvidenceFile } from '@/features/evidence/evidence';
import type { Paginated } from '@/features/org/org-api';
import { api, errorMessage } from '@/lib/api';

export type CommunityKind = 'OLAHRAGA' | 'ESPORT' | 'LAINNYA';

export const KIND_LABEL: Record<CommunityKind, string> = {
  OLAHRAGA: 'Olahraga',
  ESPORT: 'E-sport',
  LAINNYA: 'Lainnya',
};

// Same limit and types as the API's ImageFileInterceptor / IMAGE_FILES; the API checks the content again.
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export const IMAGE_ACCEPT = '.jpg,.jpeg,.png,.webp';

/** Same as the API's `community:manage`: any functionary of Departemen STI. Only hides buttons. */
export const isSti = (user: Me) => user.membership?.department?.code === 'STI';

/** apps/api/src/community/community.repository.ts (COMMUNITY_SELECT). */
export interface Community {
  id: string;
  name: string;
  kind: CommunityKind;
  description: string;
  contactPerson: string;
  archivedAt: string | null;
  logo: EvidenceFile | null;
}

/** EVENT_SELECT plus the derived phase. */
export interface CommunityEvent {
  id: string;
  title: string;
  description: string;
  startsAt: string;
  endsAt: string;
  place: string;
  signupLink: string | null;
  poster: EvidenceFile | null;
  community: { id: string; name: string; kind: CommunityKind; archivedAt: string | null };
  phase: 'UPCOMING' | 'PAST';
}

export interface CommunityQuery {
  kind?: CommunityKind;
  archived?: boolean;
  q?: string;
  page: number;
}

export interface EventQuery {
  communityId?: string;
  kind?: CommunityKind;
  past?: boolean;
  from?: string;
  to?: string;
  q?: string;
  page: number;
}

export const useCommunities = (query: CommunityQuery, limit = 12) =>
  useQuery({
    queryKey: ['community', 'list', query, limit],
    queryFn: async () =>
      (await api.get<Paginated<Community>>('/communities', { params: { ...query, limit } })).data,
    placeholderData: keepPreviousData,
  });

export const useCommunity = (id: string) =>
  useQuery({
    queryKey: ['community', 'detail', id],
    queryFn: async () => (await api.get<Community>(`/communities/${id}`)).data,
  });

export const useCommunityEvents = (query: EventQuery, limit = 12) =>
  useQuery({
    queryKey: ['community', 'events', query, limit],
    queryFn: async () =>
      (
        await api.get<Paginated<CommunityEvent>>('/community-events', {
          params: { ...query, limit },
        })
      ).data,
    placeholderData: keepPreviousData,
  });

export const useCommunityEvent = (id: string) =>
  useQuery({
    queryKey: ['community', 'event', id],
    queryFn: async () => (await api.get<CommunityEvent>(`/community-events/${id}`)).data,
  });

/** A logo or poster needs the access token, so it is fetched as a blob and shown through an object URL. */
export const useImageUrl = (path: string, fileId: string | undefined) =>
  useQuery({
    queryKey: ['community', 'image', path, fileId],
    queryFn: async () =>
      URL.createObjectURL((await api.get<Blob>(path, { responseType: 'blob' })).data),
    enabled: !!fileId,
    staleTime: Infinity,
  }).data;

/** Multipart body: every field as text, the image as `file`. */
function multipart(fields: Record<string, string>, file?: File): FormData {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  if (file) form.append('file', file);
  return form;
}

export interface CommunityInput {
  name: string;
  kind: CommunityKind;
  description: string;
  contactPerson: string;
  logo?: File;
}

export const useSaveCommunity = (id?: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ logo, ...fields }: CommunityInput) => {
      const form = multipart(fields, logo);
      const res = id
        ? await api.patch<Community>(`/communities/${id}`, form)
        : await api.post<Community>('/communities', form);
      return res.data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['community'] }),
  });
};

export const useArchiveCommunity = (id: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.post(`/communities/${id}/archive`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['community'] }),
  });
};

export interface EventInput {
  title: string;
  description: string;
  /** ISO instants with the +07:00 offset (`fromDateTimeInput`). */
  startsAt: string;
  endsAt: string;
  place: string;
  /** Empty string clears it. */
  signupLink: string;
  poster?: File;
}

export const useSaveEvent = (target: { eventId: string } | { communityId: string }) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ poster, ...fields }: EventInput) => {
      const res =
        'eventId' in target
          ? await api.patch<CommunityEvent>(
              `/community-events/${target.eventId}`,
              multipart(fields, poster),
            )
          : await api.post<CommunityEvent>(
              '/community-events',
              multipart({ ...fields, communityId: target.communityId }, poster),
            );
      return res.data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['community'] }),
  });
};

export function communityErrorMessage(error: unknown): string {
  return errorMessage(error, {
    400: 'Data tidak valid. Waktu selesai harus setelah mulai dan belum lewat; link harus http(s); gambar JPG, PNG, atau WebP.',
    403: 'Hanya Mahasiswa TC terverifikasi yang bisa melihat; mengelola khusus Departemen STI.',
    404: 'Komunitas atau acara tidak ditemukan.',
    409: 'Nama komunitas sudah dipakai, komunitas sudah diarsipkan, atau komunitas yang diarsipkan tidak bisa membuat acara baru.',
    413: 'Gambar lebih dari 2 MB.',
  });
}
