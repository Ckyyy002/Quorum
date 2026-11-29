import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Paginated } from '@/features/org/org-api';
import { api, errorMessage } from '@/lib/api';

export type VerificationStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'REVOKED';

/** apps/api/src/users/verification.repository.ts (WITH_USER). */
export interface Verification {
  id: string;
  nrp: string;
  batchYear: number;
  status: VerificationStatus;
  reason: string | null;
  createdAt: string;
  decidedAt: string | null;
  user: { id: string; name: string; email: string; nrp: string | null };
  decidedBy: { id: string; name: string } | null;
}

export const STATUS_LABEL: Record<VerificationStatus, string> = {
  PENDING: 'Menunggu',
  APPROVED: 'Terverifikasi',
  REJECTED: 'Ditolak',
  REVOKED: 'Dicabut',
};

/** My latest request. The API answers `null` with an empty body, which Axios gives back as ''. */
export const useMyVerification = () =>
  useQuery({
    queryKey: ['verification', 'mine'],
    queryFn: async () => (await api.get<Verification | ''>('/me/verification')).data || null,
  });

export const useRequestVerification = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { nrp: string; batchYear: number }) =>
      (await api.post<Verification>('/me/verification', input)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['verification'] }),
  });
};

export interface VerificationQuery {
  status?: VerificationStatus;
  batchYear?: number;
  q?: string;
  page: number;
}

export const useVerifications = (query: VerificationQuery) =>
  useQuery({
    queryKey: ['verification', 'list', query],
    queryFn: async () =>
      (
        await api.get<Paginated<Verification>>('/verifications', {
          params: { ...query, limit: 20 },
        })
      ).data,
    placeholderData: keepPreviousData,
  });

export const useDecideVerification = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      action,
      reason,
    }: {
      id: string;
      action: 'approve' | 'reject' | 'revoke';
      reason?: string;
    }) => api.post(`/verifications/${id}/${action}`, reason ? { reason } : {}),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['verification'] }),
  });
};

export function verificationErrorMessage(error: unknown): string {
  return errorMessage(error, {
    400: 'Data tidak valid. NRP 10 digit, angkatan 2000 sampai tahun ini, alasan minimal 10 karakter.',
    403: 'Hanya Admin Sistem yang boleh memverifikasi.',
    404: 'Pengajuan sudah tidak ada. Muat ulang halaman.',
    409: 'Tidak bisa diproses: pengajuan masih menunggu, sudah diputuskan, kamu sudah fungsionaris, atau NRP dipakai akun lain.',
  });
}
