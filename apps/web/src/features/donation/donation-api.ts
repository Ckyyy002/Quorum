import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Me } from '@/features/auth/auth-api';
import type { EvidenceFile } from '@/features/evidence/evidence';
import type { Paginated } from '@/features/org/org-api';
import { api, errorMessage } from '@/lib/api';

export type DriveStatus = 'OPEN' | 'CLOSED';
export type DonationStatus = 'PENDING' | 'VERIFIED' | 'REJECTED';

export const DONATION_STATUS_LABEL: Record<DonationStatus, string> = {
  PENDING: 'Menunggu verifikasi',
  VERIFIED: 'Terverifikasi',
  REJECTED: 'Ditolak',
};

// Same limits and types as the API (DONATION_PROOF_FILES, ImageFileInterceptor); the API checks the content again.
export const MAX_PROOF_BYTES = 2 * 1024 * 1024;
export const PROOF_ACCEPT = '.jpg,.jpeg,.png,.pdf';
export const MAX_DISBURSEMENT_BYTES = 10 * 1024 * 1024;
export const DISBURSEMENT_ACCEPT = '.jpg,.jpeg,.png,.webp,.pdf';

/** Same as `donation:verify`: any SSD functionary. Only hides buttons. */
export const isSsd = (me: Me) => me.membership?.department?.code === 'SSD';
/** Same as `donation:manage`: the Kadep/Sekdep SSD. */
export const managesDrives = (me: Me) => isSsd(me) && me.membership?.roleGroup === 'DEPT_LEAD';

/** apps/api/src/donation/donation.repository.ts DRIVE_SELECT plus `transparency()`. */
export interface Drive {
  id: string;
  title: string;
  description: string;
  target: number;
  startsOn: string;
  endsOn: string;
  officialAccount: string;
  status: DriveStatus;
  poster: EvidenceFile | null;
  collected: number;
  percent: number;
  disbursed: number;
  balance: number;
}

/** SSD's view: anonymous donations come with `displayName: 'Anonim'` and no donor. */
export interface Donation {
  id: string;
  amount: number;
  transferredOn: string;
  anonymous: boolean;
  displayName: string;
  status: DonationStatus;
  reason: string | null;
  createdAt: string;
  donor: { id: string; name: string } | null;
  drive?: { id: string; title: string };
}

export interface Disbursement {
  id: string;
  disbursedOn: string;
  recipient: string;
  amount: number;
  description: string;
  proof: EvidenceFile;
}

export interface Report {
  drive: Drive;
  donations: Paginated<{ id: string; name: string; amount: number; transferredOn: string }>;
  disbursements: Disbursement[];
}

export const useDrives = (query: { status?: DriveStatus; q?: string; page: number }, limit = 12) =>
  useQuery({
    queryKey: ['donation', 'drives', query, limit],
    queryFn: async () =>
      (await api.get<Paginated<Drive>>('/donation-drives', { params: { ...query, limit } })).data,
    placeholderData: keepPreviousData,
  });

export const useReport = (id: string, page: number) =>
  useQuery({
    queryKey: ['donation', 'report', id, page],
    queryFn: async () =>
      (await api.get<Report>(`/donation-drives/${id}/report`, { params: { page, limit: 20 } }))
        .data,
    placeholderData: keepPreviousData,
  });

export const useQueue = (
  id: string,
  status: DonationStatus | undefined,
  page: number,
  enabled: boolean,
) =>
  useQuery({
    queryKey: ['donation', 'queue', id, status, page],
    queryFn: async () =>
      (
        await api.get<Paginated<Donation>>(`/donation-drives/${id}/donations`, {
          params: { status, page, limit: 20 },
        })
      ).data,
    enabled,
    placeholderData: keepPreviousData,
  });

export const useMyDonations = (page: number) =>
  useQuery({
    queryKey: ['donation', 'mine', page],
    queryFn: async () =>
      (await api.get<Paginated<Donation>>('/me/donations', { params: { page, limit: 10 } })).data,
    placeholderData: keepPreviousData,
  });

/** The poster needs the access token, so it is fetched as a blob and shown through an object URL. */
export const usePosterUrl = (id: string, posterId: string | undefined) =>
  useQuery({
    queryKey: ['donation', 'poster', id, posterId],
    queryFn: async () =>
      URL.createObjectURL(
        (await api.get<Blob>(`/donation-drives/${id}/poster`, { responseType: 'blob' })).data,
      ),
    enabled: !!posterId,
    staleTime: Infinity,
  }).data;

/** Every donation write refreshes every donation query (totals change with each decision). */
const useDonationMutation = <I, O = unknown>(fn: (input: I) => Promise<O>) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['donation'] }),
  });
};

/** Text fields plus an optional `file`, as multipart. */
function multipart(fields: Record<string, string | number | boolean>, file?: File) {
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) body.append(key, String(value));
  if (file) body.append('file', file);
  return body;
}

export interface DriveInput {
  title: string;
  description: string;
  target: number;
  startsOn: string;
  endsOn: string;
  officialAccount: string;
  poster?: File;
}

export const useSaveDrive = (id?: string) =>
  useDonationMutation(async ({ poster, ...fields }: DriveInput) => {
    const body = multipart({ ...fields }, poster);
    return (
      id
        ? await api.patch<Drive>(`/donation-drives/${id}`, body)
        : await api.post<Drive>('/donation-drives', body)
    ).data;
  });

export const useCloseDrive = (id: string) =>
  useDonationMutation(() => api.post(`/donation-drives/${id}/close`));

export const useDonate = (driveId: string) =>
  useDonationMutation(
    (input: {
      amount: number;
      transferredOn: string;
      anonymous: boolean;
      displayName: string;
      proof: File;
    }) =>
      api.post(
        `/donation-drives/${driveId}/donations`,
        multipart(
          {
            amount: input.amount,
            transferredOn: input.transferredOn,
            anonymous: input.anonymous,
            ...(!input.anonymous && { displayName: input.displayName }),
          },
          input.proof,
        ),
      ),
  );

export const useDecide = () =>
  useDonationMutation((input: { id: string; status: 'VERIFIED' | 'REJECTED'; reason?: string }) =>
    api.post(`/donations/${input.id}/decision`, { status: input.status, reason: input.reason }),
  );

export const useDisburse = (driveId: string) =>
  useDonationMutation(
    ({
      proof,
      ...fields
    }: {
      disbursedOn: string;
      recipient: string;
      amount: number;
      description: string;
      proof: File;
    }) => api.post(`/donation-drives/${driveId}/disbursements`, multipart(fields, proof)),
  );

export function donationErrorMessage(error: unknown): string {
  return errorMessage(error, {
    400: 'Data tidak valid. Bukti wajib JPG, PNG, atau PDF; tanggal transfer tidak boleh di masa depan; alasan penolakan minimal 10 karakter.',
    403: 'Tindakan ini khusus Departemen SSD, atau bukti transfer hanya bisa dilihat SSD dan donatur.',
    404: 'Penggalangan dana atau donasi tidak ditemukan.',
    409: 'Tidak bisa diproses: penggalangan sudah ditutup atau di luar periode, donasi sudah diputuskan, atau penyaluran melebihi dana terverifikasi.',
    413: 'File terlalu besar (bukti donasi maks. 2 MB, bukti penyaluran maks. 10 MB, poster maks. 2 MB).',
  });
}
