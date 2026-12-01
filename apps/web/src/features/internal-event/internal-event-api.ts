import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Me } from '@/features/auth/auth-api';
import type { EvidenceFile } from '@/features/evidence/evidence';
import type { Paginated } from '@/features/org/org-api';
import { api, errorMessage } from '@/lib/api';

export type EventAudience = 'FUNGSIONARIS' | 'FUNGSIONARIS_DAN_MAHASISWA';

export const AUDIENCE_LABEL: Record<EventAudience, string> = {
  FUNGSIONARIS: 'Khusus fungsionaris',
  FUNGSIONARIS_DAN_MAHASISWA: 'Fungsionaris dan mahasiswa TC',
};

// Mirrors of `internal-event:manage|publish` in apps/api/src/policy/domain/policy.ts; they only hide buttons.
export const isIa = (user: Me) => user.membership?.department?.code === 'IA';
export const publishesEvents = (user: Me) =>
  isIa(user) && user.membership?.roleGroup === 'DEPT_LEAD';

/** apps/api/src/internal-event/internal-event.service.ts `view()` (+ detail fields). */
export interface InternalEvent {
  id: string;
  name: string;
  description: string;
  startsAt: string;
  endsAt: string;
  place: string;
  audience: EventAudience;
  quota: number | null;
  registrationDeadline: string;
  status: 'DRAFT' | 'PUBLISHED';
  attendanceOpen: boolean;
  poster: EvidenceFile | null;
  registered: number;
  seatsLeft: number | null;
  inAudience?: boolean;
  myRegistration?: { id: string; attendedAt: string | null } | null;
}

export interface Registration {
  id: string;
  attendedAt: string | null;
  createdAt: string;
  user: { id: string; name: string; nrp: string | null };
}

export interface RecapLine {
  label: string;
  registered: number;
  attended: number;
}

export interface Recap {
  total: { registered: number; attended: number };
  byDepartment: RecapLine[];
  byBatch: RecapLine[];
}

function useEventMutation<I, O>(fn: (input: I) => Promise<O>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['internal-event'] }),
  });
}

export const useInternalEvents = (
  query: { past?: boolean; q?: string; page: number },
  limit = 12,
) =>
  useQuery({
    queryKey: ['internal-event', 'list', query, limit],
    queryFn: async () =>
      (
        await api.get<Paginated<InternalEvent>>('/internal-events', {
          params: { ...query, limit },
        })
      ).data,
    placeholderData: keepPreviousData,
  });

export const useInternalEvent = (id: string) =>
  useQuery({
    queryKey: ['internal-event', 'detail', id],
    queryFn: async () => (await api.get<InternalEvent>(`/internal-events/${id}`)).data,
  });

export const usePosterUrl = (id: string, posterId: string | undefined) =>
  useQuery({
    queryKey: ['internal-event-poster', id, posterId],
    queryFn: async () =>
      URL.createObjectURL(
        (await api.get<Blob>(`/internal-events/${id}/poster`, { responseType: 'blob' })).data,
      ),
    enabled: !!posterId,
    staleTime: Infinity,
  }).data;

export interface EventInput {
  name: string;
  description: string;
  /** ISO instants with the +07:00 offset (`fromDateTimeInput`). */
  startsAt: string;
  endsAt: string;
  registrationDeadline: string;
  place: string;
  audience: EventAudience;
  /** Empty string = no limit. */
  quota: string;
  poster?: File;
}

export const useSaveInternalEvent = (id?: string) =>
  useEventMutation(async ({ poster, ...fields }: EventInput) => {
    const form = new FormData();
    for (const [key, value] of Object.entries(fields)) form.append(key, value);
    if (poster) form.append('file', poster);
    const res = id
      ? await api.patch<InternalEvent>(`/internal-events/${id}`, form)
      : await api.post<InternalEvent>('/internal-events', form);
    return res.data;
  });

export const usePublishEvent = (id: string) =>
  useEventMutation(() => api.post(`/internal-events/${id}/publish`));

export const useRegister = (id: string) =>
  useEventMutation(() => api.post(`/internal-events/${id}/registrations`));

export const useCancelRegistration = (id: string) =>
  useEventMutation(() => api.delete(`/internal-events/${id}/registrations/me`));

export const useRegistrations = (id: string, page: number, enabled: boolean) =>
  useQuery({
    queryKey: ['internal-event', 'registrations', id, page],
    queryFn: async () =>
      (
        await api.get<Paginated<Registration>>(`/internal-events/${id}/registrations`, {
          params: { page, limit: 20 },
        })
      ).data,
    enabled,
    placeholderData: keepPreviousData,
  });

export const useRecap = (id: string, enabled: boolean) =>
  useQuery({
    queryKey: ['internal-event', 'recap', id],
    queryFn: async () => (await api.get<Recap>(`/internal-events/${id}/attendance/recap`)).data,
    enabled,
    refetchInterval: 15_000,
  });

export const useToggleAttendance = (id: string, open: boolean) =>
  useEventMutation(() => api.post(`/internal-events/${id}/attendance/${open ? 'close' : 'open'}`));

/** The token lives 60 s; fetching every 30 s keeps the code on screen valid while it is scanned. */
export const useEventQrToken = (id: string, enabled: boolean) =>
  useQuery({
    queryKey: ['internal-event-token', id],
    queryFn: async () =>
      (
        await api.get<{ token: string; expiresAt: string }>(
          `/internal-events/${id}/attendance/token`,
        )
      ).data,
    enabled,
    refetchInterval: 30_000,
  });

export const useEventCheckIn = (id: string) =>
  useEventMutation((token: string) => api.post(`/internal-events/${id}/check-in`, { token }));

export function internalEventErrorMessage(error: unknown): string {
  return errorMessage(error, {
    400: 'Data tidak valid, presensi belum dibuka, atau QR kedaluwarsa. Pindai ulang QR terbaru.',
    403: 'Acara ini khusus fungsionaris, kamu belum terdaftar, atau tindakan ini khusus Departemen IA.',
    404: 'Acara tidak ditemukan atau masih draf.',
    409: 'Tidak bisa diproses: pendaftaran ditutup, kuota penuh, sudah terdaftar, sudah dipublikasikan, atau presensi sudah tercatat.',
    413: 'Poster lebih dari 2 MB.',
  });
}
