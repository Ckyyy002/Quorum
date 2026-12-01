import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Me } from '@/features/auth/auth-api';
import type { Paginated } from '@/features/org/org-api';
import { api, errorMessage } from '@/lib/api';

export type ProgramStatus = 'DRAFT' | 'PUBLISHED' | 'CLOSED';
export type RegistrationStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED';
export type PassStatus = 'ONGOING' | 'PASSED' | 'NOT_PASSED';

export const PROGRAM_STATUS_LABEL: Record<ProgramStatus, string> = {
  DRAFT: 'Draf',
  PUBLISHED: 'Dibuka',
  CLOSED: 'Ditutup',
};
export const REGISTRATION_LABEL: Record<RegistrationStatus, string> = {
  PENDING: 'Menunggu seleksi',
  ACCEPTED: 'Diterima',
  REJECTED: 'Tidak lolos',
};
export const PASS_LABEL: Record<PassStatus, string> = {
  ONGOING: 'Berjalan',
  PASSED: 'Lulus',
  NOT_PASSED: 'Tidak lulus',
};

/** Same as `program:manage`: any functionary of Departemen SRD. Only hides buttons. */
export const isSrd = (me: Me) => me.membership?.department?.code === 'SRD';
/** Same as `program:publish`: the Kadep/Sekdep SRD. */
export const publishesPrograms = (me: Me) => isSrd(me) && me.membership?.roleGroup === 'DEPT_LEAD';

export interface Session {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  place: string;
  attendanceOpen: boolean;
  _count: { attendances: number };
}

/** apps/api/src/program/program.repository.ts PROGRAM_SELECT plus the detail fields. */
export interface Program {
  id: string;
  name: string;
  description: string;
  targetBatches: number[];
  quota: number | null;
  registrationOpensAt: string;
  registrationClosesAt: string;
  passThreshold: number;
  selective: boolean;
  status: ProgramStatus;
  sessions: Session[];
  /** Detail only. */
  taken?: number;
  inTargetBatch?: boolean;
  myRegistration?: { id: string; status: RegistrationStatus } | null;
}

export interface Pass {
  attended: number;
  total: number;
  percent: number;
  status: PassStatus;
}

export interface Mine {
  registration: { id: string; status: RegistrationStatus };
  sessions: {
    id: string;
    title: string;
    startsAt: string;
    endsAt: string;
    place: string;
    attended: boolean;
  }[];
  pass: Pass;
}

export interface Registration {
  id: string;
  status: RegistrationStatus;
  createdAt: string;
  user: { id: string; name: string; nrp: string | null };
  pass: Pass;
}

export const batchesLabel = (batches: number[]) =>
  batches.length === 0 ? 'Semua angkatan' : `Angkatan ${batches.join(', ')}`;

export const usePrograms = (
  query: { status?: ProgramStatus; q?: string; page: number },
  limit = 12,
) =>
  useQuery({
    queryKey: ['program', 'list', query, limit],
    queryFn: async () =>
      (await api.get<Paginated<Program>>('/programs', { params: { ...query, limit } })).data,
    placeholderData: keepPreviousData,
  });

export const useProgram = (id: string) =>
  useQuery({
    queryKey: ['program', 'detail', id],
    queryFn: async () => (await api.get<Program>(`/programs/${id}`)).data,
    // Seats taken and per-session check-ins change while SRD has the page open during a session.
    refetchInterval: 15_000,
  });

/** US-15.4: only for someone registered; the API answers 404 otherwise. */
export const useMine = (id: string, enabled: boolean) =>
  useQuery({
    queryKey: ['program', 'mine', id],
    queryFn: async () => (await api.get<Mine>(`/programs/${id}/me`)).data,
    enabled,
  });

export const useRegistrations = (id: string, page: number, enabled: boolean) =>
  useQuery({
    queryKey: ['program', 'registrations', id, page],
    queryFn: async () =>
      (
        await api.get<Paginated<Registration>>(`/programs/${id}/registrations`, {
          params: { page, limit: 20 },
        })
      ).data,
    enabled,
    placeholderData: keepPreviousData,
    refetchInterval: 15_000,
  });

/** Every program write refreshes every program query. */
const useProgramMutation = <I, O>(fn: (input: I) => Promise<O>) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['program'] }),
  });
};

export interface ProgramInput {
  name: string;
  description: string;
  targetBatches: number[];
  quota: number | null;
  registrationOpensAt: string;
  registrationClosesAt: string;
  passThreshold: number;
  selective?: boolean;
}

export const useSaveProgram = (id?: string) =>
  useProgramMutation(async (input: ProgramInput) => {
    const res = id
      ? await api.patch<Program>(`/programs/${id}`, input)
      : await api.post<Program>('/programs', input);
    return res.data;
  });

export const useProgramAction = (id: string) =>
  useProgramMutation((action: 'publish' | 'close') => api.post(`/programs/${id}/${action}`));

export const useDeleteProgram = (id: string) =>
  useProgramMutation(() => api.delete(`/programs/${id}`));

export const useAddSession = (programId: string) =>
  useProgramMutation((input: { title: string; startsAt: string; endsAt: string; place: string }) =>
    api.post(`/programs/${programId}/sessions`, input),
  );

export const useRegister = (id: string) =>
  useProgramMutation(() => api.post(`/programs/${id}/registrations`));

export const useCancel = (id: string) =>
  useProgramMutation(() => api.delete(`/programs/${id}/registrations/me`));

export const useDecide = () =>
  useProgramMutation((input: { id: string; status: 'ACCEPTED' | 'REJECTED' }) =>
    api.post(`/program-registrations/${input.id}/decision`, { status: input.status }),
  );

export const useToggleSessionAttendance = (sessionId: string, open: boolean) =>
  useProgramMutation(() =>
    api.post(`/program-sessions/${sessionId}/attendance/${open ? 'close' : 'open'}`),
  );

/** The token lives 60 s; fetching every 30 s keeps the code on screen valid while it is scanned. */
export const useSessionQrToken = (sessionId: string, enabled: boolean) =>
  useQuery({
    queryKey: ['program-token', sessionId],
    queryFn: async () =>
      (
        await api.get<{ token: string; expiresAt: string }>(
          `/program-sessions/${sessionId}/attendance/token`,
        )
      ).data,
    enabled,
    refetchInterval: 30_000,
  });

export const useSessionCheckIn = (sessionId: string) =>
  useProgramMutation(
    async (token: string) =>
      (await api.post<{ programId: string }>(`/program-sessions/${sessionId}/check-in`, { token }))
        .data,
  );

export function programErrorMessage(error: unknown): string {
  return errorMessage(error, {
    400: 'Data tidak valid, presensi belum dibuka, atau QR kedaluwarsa. Pindai ulang QR terbaru.',
    403: 'Program ini untuk angkatan lain, kamu belum diterima sebagai peserta, atau tindakan ini khusus Departemen SRD.',
    404: 'Program tidak ditemukan, masih draf, atau kamu belum terdaftar.',
    409: 'Tidak bisa diproses: pendaftaran belum dibuka atau sudah ditutup, kuota penuh, sudah terdaftar, sudah diputuskan, program sudah ditutup, atau presensi sudah tercatat.',
  });
}
