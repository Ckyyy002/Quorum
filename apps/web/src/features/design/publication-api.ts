import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Me } from '@/features/auth/auth-api';
import type { EvidenceFile } from '@/features/evidence/evidence';
import type { Paginated } from '@/features/org/org-api';
import { api, errorMessage } from '@/lib/api';
import type { DesignKind } from './design-api';

export type SocialPlatform = 'INSTAGRAM' | 'LINKEDIN' | 'X' | 'WEBSITE';
export type PublicationStatus = 'SCHEDULED' | 'POSTED' | 'CANCELLED';

export const PLATFORM_LABEL: Record<SocialPlatform, string> = {
  INSTAGRAM: 'Instagram',
  LINKEDIN: 'LinkedIn',
  X: 'X',
  WEBSITE: 'Website',
};
export const PUBLICATION_STATUS_LABEL: Record<PublicationStatus, string> = {
  SCHEDULED: 'Terjadwal',
  POSTED: 'Tayang',
  CANCELLED: 'Dibatalkan',
};
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

/** Same as `publication:process`: Biro Sosial Media and the Kadep/Sekdep CMI. Only hides buttons. */
export const isSocialMedia = (me: Me) =>
  me.membership?.department?.code === 'CMI' &&
  (me.membership.biro?.code === 'SOSIAL_MEDIA' || me.membership.roleGroup === 'DEPT_LEAD');

const BPH_GROUPS = ['KETUA', 'SEKJEN_BIDANG', 'SEKJEN_ADM', 'SEKJEN_KEU'];
/** Same as `publication:view`: CMI and BPH read the social media calendar. */
export const seesPublications = (me: Me) =>
  me.membership?.department?.code === 'CMI' || BPH_GROUPS.includes(me.membership?.roleGroup ?? '');
/** Same as `documentation:view` for a proker of `departmentId`. */
export const seesDocumentation = (me: Me, departmentId: string) =>
  seesPublications(me) || me.membership?.department?.id === departmentId;

/** apps/api/src/design/publication.repository.ts PUBLICATION_SELECT. */
export interface Publication {
  id: string;
  platform: SocialPlatform;
  caption: string;
  scheduledAt: string;
  status: PublicationStatus;
  postLink: string | null;
  postedAt: string | null;
  reach: number | null;
  likes: number | null;
  comments: number | null;
  requester: { id: string; name: string };
  designRequest: {
    id: string;
    kind: DesignKind;
    resultLink: string | null;
    resultFile: EvidenceFile | null;
    proker: { id: string; name: string };
  };
}

/** apps/api/src/design/publication.repository.ts DOCUMENTATION_SELECT. */
export interface Documentation {
  id: string;
  title: string;
  videoLink: string | null;
  createdAt: string;
  file: EvidenceFile | null;
  designRequest: { id: string; kind: DesignKind } | null;
  uploadedBy: { id: string; name: string };
}

export const useDesignPublications = (designId: string) =>
  useQuery({
    queryKey: ['publication', 'design', designId],
    queryFn: async () =>
      (await api.get<Publication[]>(`/design-requests/${designId}/publications`)).data,
  });

export const usePublicationCalendar = (
  range: { from: string; to: string; platform?: SocialPlatform },
  enabled: boolean,
) =>
  useQuery({
    queryKey: ['publication', 'calendar', range],
    queryFn: async () => (await api.get<Publication[]>('/publications', { params: range })).data,
    placeholderData: keepPreviousData,
    enabled,
  });

export const useDocumentation = (prokerId: string, page: number, enabled: boolean) =>
  useQuery({
    queryKey: ['publication', 'documentation', prokerId, page],
    queryFn: async () =>
      (
        await api.get<Paginated<Documentation>>(`/prokers/${prokerId}/documentation`, {
          params: { page, limit: 12 },
        })
      ).data,
    placeholderData: keepPreviousData,
    enabled,
  });

const usePublicationMutation = <I>(fn: (input: I) => Promise<unknown>) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['publication'] }),
  });
};

export const usePublish = (designId: string) =>
  usePublicationMutation(
    (input: { platform: SocialPlatform; caption: string; scheduledAt: string }) =>
      api.post(`/design-requests/${designId}/publications`, input),
  );

export const useReschedule = () =>
  usePublicationMutation((input: { id: string; scheduledAt: string }) =>
    api.patch(`/publications/${input.id}`, { scheduledAt: input.scheduledAt }),
  );

export const useMarkPosted = () =>
  usePublicationMutation((input: { id: string; postLink: string }) =>
    api.post(`/publications/${input.id}/posted`, { postLink: input.postLink }),
  );

export const useCancelPublication = () =>
  usePublicationMutation((id: string) => api.post(`/publications/${id}/cancel`));

export const useEngagement = () =>
  usePublicationMutation(
    ({ id, ...numbers }: { id: string; reach: number; likes: number; comments: number }) =>
      api.put(`/publications/${id}/engagement`, numbers),
  );

export const useAddDocumentation = (prokerId: string) =>
  usePublicationMutation(
    (input: { title: string; file?: File; videoLink?: string; designRequestId?: string }) => {
      const body = new FormData();
      body.append('title', input.title);
      if (input.file) body.append('file', input.file);
      if (input.videoLink) body.append('videoLink', input.videoLink);
      if (input.designRequestId) body.append('designRequestId', input.designRequestId);
      return api.post(`/prokers/${prokerId}/documentation`, body);
    },
  );

export function publicationErrorMessage(error: unknown): string {
  return errorMessage(error, {
    400: 'Data tidak valid: jadwal harus di masa depan, link harus https://, angka tidak boleh negatif, atau isi foto ATAU link video (JPG/PNG).',
    403: 'Langkah ini hanya untuk peminta desain, Biro Sosial Media, atau anggota CMI/departemen proker.',
    404: 'Publikasi, desain, atau proker tidak ditemukan.',
    409: 'Tidak bisa diproses: desain belum disetujui, platform ini sudah terjadwal, atau status publikasi sudah berubah. Muat ulang.',
    413: 'Foto lebih dari 10 MB.',
  });
}
