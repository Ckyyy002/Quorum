import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Me } from '@/features/auth/auth-api';
import type { Paginated } from '@/features/org/org-api';
import { api, errorMessage } from '@/lib/api';

export type GdpfAspect = 'PENDIDIKAN' | 'KESEJAHTERAAN' | 'HARMONIS' | 'SUPORTIF';
export type IndicatorKind = 'SUBJECTIVE_360' | 'OBJECTIVE';
export type RaterRelation = 'SUPERIOR' | 'PEER' | 'REPORT';
export type AssessmentStatus = 'UPCOMING' | 'OPEN' | 'CLOSED';

export const ASPECT_LABEL: Record<GdpfAspect, string> = {
  PENDIDIKAN: 'Pendidikan',
  KESEJAHTERAAN: 'Kesejahteraan',
  HARMONIS: 'Harmonis',
  SUPORTIF: 'Suportif',
};
export const KIND_LABEL: Record<IndicatorKind, string> = {
  SUBJECTIVE_360: 'Penilaian 360',
  OBJECTIVE: 'Objektif',
};
export const RELATION_LABEL: Record<RaterRelation, string> = {
  SUPERIOR: 'Atasan',
  PEER: 'Rekan',
  REPORT: 'Bawahan',
};
export const ASSESSMENT_STATUS_LABEL: Record<AssessmentStatus, string> = {
  UPCOMING: 'Belum dibuka',
  OPEN: 'Dibuka',
  CLOSED: 'Ditutup',
};

/**
 * Mirrors `gdpf:manage` to hide the menu: Biro Personalia, or the Sekjen Bidang of the Personalia kesekjenan.
 * The API decides by the special biro the Sekjen leads; this only reads the seeded code.
 */
export const isPersonalia = (me: Me) =>
  me.membership?.department?.code === 'PERSONALIA' ||
  (me.membership?.roleGroup === 'SEKJEN_BIDANG' && me.membership.kesekjenan?.code === 'PERSONALIA');

export interface Indicator {
  id: string;
  label: string;
  kind: IndicatorKind;
  weight: number;
  active: boolean;
}
export interface SubValue {
  id: string;
  aspect: GdpfAspect;
  name: string;
  sortOrder: number;
  indicators: Indicator[];
}
export interface Assessment {
  id: string;
  name: string;
  opensAt: string;
  closesAt: string;
  status: AssessmentStatus;
  assignments: number;
}
export interface Person {
  id: string;
  position: string;
  user: { name: string };
  department: { name: string } | null;
  biro: { name: string } | null;
}
export interface Assignment {
  id: string;
  relation: RaterRelation;
  /** Null on the viewer's own rows: nobody sees who rates them. */
  rater: Person | null;
  ratee: Person;
  rated: boolean;
}
export interface MyAssignment {
  id: string;
  relation: RaterRelation;
  assessment: {
    id: string;
    name: string;
    opensAt: string;
    closesAt: string;
    status: AssessmentStatus;
  };
  ratee: Person;
  ratings: { indicatorId: string; score: number; comment: string | null }[];
}

export const useSubValues = () =>
  useQuery({
    queryKey: ['gdpf', 'sub-values'],
    queryFn: async () => (await api.get<SubValue[]>('/gdpf/sub-values')).data,
  });

export const useAssessments = () =>
  useQuery({
    queryKey: ['gdpf', 'assessments'],
    queryFn: async () => (await api.get<Assessment[]>('/assessments')).data,
  });

export const useAssignments = (assessmentId: string, query: { q?: string; page: number }) =>
  useQuery({
    queryKey: ['gdpf', 'assignments', assessmentId, query],
    queryFn: async () =>
      (
        await api.get<Paginated<Assignment>>(`/assessments/${assessmentId}/assignments`, {
          params: { ...query, limit: 20 },
        })
      ).data,
    placeholderData: keepPreviousData,
  });

export const useMembers = (q: string) =>
  useQuery({
    queryKey: ['gdpf', 'members', q],
    queryFn: async () => (await api.get<Person[]>('/gdpf/members', { params: { q } })).data,
    enabled: q.trim().length >= 2,
  });

export const useMyAssignments = () =>
  useQuery({
    queryKey: ['gdpf', 'mine'],
    queryFn: async () => (await api.get<MyAssignment[]>('/me/assessment-assignments')).data,
  });

const useGdpfMutation = <I>(fn: (input: I) => Promise<unknown>) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['gdpf'] }),
  });
};

export const useCreateSubValue = () =>
  useGdpfMutation((input: { aspect: GdpfAspect; name: string }) =>
    api.post('/gdpf/sub-values', input),
  );
export const useCreateIndicator = () =>
  useGdpfMutation(
    (input: { subValueId: string; label: string; kind: IndicatorKind; weight: number }) =>
      api.post('/gdpf/indicators', input),
  );
export const useUpdateIndicator = () =>
  useGdpfMutation(({ id, ...input }: { id: string; weight?: number; active?: boolean }) =>
    api.patch(`/gdpf/indicators/${id}`, input),
  );
export const useCreateAssessment = () =>
  useGdpfMutation((input: { name: string; opensOn: string; lastDay: string }) =>
    api.post('/assessments', input),
  );
export const useAddAssignment = (assessmentId: string) =>
  useGdpfMutation(
    (input: { raterMembershipId: string; rateeMembershipId: string; relation: RaterRelation }) =>
      api.post(`/assessments/${assessmentId}/assignments`, input),
  );
export const useRemoveAssignment = () =>
  useGdpfMutation((id: string) => api.delete(`/assessment-assignments/${id}`));
export const useSaveRatings = (assignmentId: string) =>
  useGdpfMutation((ratings: { indicatorId: string; score: number; comment?: string }[]) =>
    api.put(`/assessment-assignments/${assignmentId}/ratings`, { ratings }),
  );

export function gdpfErrorMessage(error: unknown): string {
  return errorMessage(error, {
    400: 'Data tidak valid: tanggal tidak boleh lewat, hari terakhir tidak sebelum hari pertama, bobot 1–100, nilai 1–5 untuk setiap indikator 360, atau penilai sama dengan yang dinilai.',
    403: 'Hanya Biro Personalia yang mengelola penilaian GDPF, dan hanya penilai yang ditugaskan yang mengisi nilai.',
    404: 'Data penilaian tidak ditemukan.',
    409: 'Tidak bisa diproses: ada penilaian yang sedang dibuka (indikator terkunci), nama sudah dipakai, penilai sudah ada atau sudah mengisi, atau periode penilaian tidak sedang dibuka.',
  });
}
