import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Me } from '@/features/auth/auth-api';
import type { EvidenceFile } from '@/features/evidence/evidence';
import type { Paginated } from '@/features/org/org-api';
import { api, errorMessage } from '@/lib/api';

export type Availability = 'TERSEDIA' | 'HAMPIR_HABIS' | 'HABIS';
export type PaymentMethod = 'TUNAI' | 'TRANSFER';

export const AVAILABILITY_LABEL: Record<Availability, string> = {
  TERSEDIA: 'Tersedia',
  HAMPIR_HABIS: 'Hampir habis',
  HABIS: 'Habis',
};

export const METHOD_LABEL: Record<PaymentMethod, string> = { TUNAI: 'Tunai', TRANSFER: 'Transfer' };

export const REASON_LABEL: Record<string, string> = {
  INITIAL: 'Stok awal',
  RESTOCK: 'Restock',
  SALE: 'Penjualan',
  SALE_CANCELLED: 'Penjualan dibatalkan',
};

// Mirrors of the API rules in apps/api/src/policy/domain/policy.ts; they only hide buttons.
const inEdd = (user: Me) => user.membership?.department?.code === 'EDD';
/** `merch:manage`. */
export const isEdd = inEdd;
/** `merch:report`: EDD and the Sekjen Keuangan see stock, cost price, sales and the report. */
export const seesMoney = (user: Me) => inEdd(user) || user.membership?.roleGroup === 'SEKJEN_KEU';
/** `merch:deposit`: the Kadep/Sekdep of EDD. */
export const recordsDeposits = (user: Me) =>
  inEdd(user) && user.membership?.roleGroup === 'DEPT_LEAD';

export const MAX_PHOTOS = 3;

/** apps/api/src/merch/merch.service.ts `view()`: stock and costPrice only for EDD and Sekjen Keu. */
export interface Product {
  id: string;
  name: string;
  description: string;
  price: number;
  costPrice?: number;
  archivedAt: string | null;
  variants: { id: string; name: string; availability: Availability; stock?: number }[];
  photos: { id: string }[];
}

export interface Movement {
  id: string;
  delta: number;
  reason: string;
  note: string | null;
  createdAt: string;
  variant: { id: string; name: string };
  createdBy: { id: string; name: string };
}

export interface Sale {
  id: string;
  quantity: number;
  unitPrice: number;
  unitCost: number;
  method: PaymentMethod;
  buyerName: string | null;
  soldAt: string;
  cancelledAt: string | null;
  variant: { id: string; name: string; product: { id: string; name: string } };
  createdBy: { id: string; name: string };
}

export interface Report {
  products: {
    productId: string;
    productName: string;
    quantity: number;
    revenue: number;
    cost: number;
    profit: number;
  }[];
  totals: { quantity: number; revenue: number; cost: number; profit: number };
  deposited: number;
}

export interface Deposit {
  id: string;
  depositedOn: string;
  amount: number;
  note: string | null;
  proof: EvidenceFile;
  createdBy: { id: string; name: string };
}

export interface DayRange {
  from?: string;
  to?: string;
}

const invalidate = (queryClient: ReturnType<typeof useQueryClient>) =>
  queryClient.invalidateQueries({ queryKey: ['merch'] });

/** A mutation that refreshes every merch query afterwards. */
function useMerchMutation<I, O>(fn: (input: I) => Promise<O>) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => invalidate(queryClient) });
}

export const useProducts = (query: { archived?: boolean; q?: string; page: number }, limit = 12) =>
  useQuery({
    queryKey: ['merch', 'products', query, limit],
    queryFn: async () =>
      (await api.get<Paginated<Product>>('/products', { params: { ...query, limit } })).data,
    placeholderData: keepPreviousData,
  });

export const useProduct = (id: string) =>
  useQuery({
    queryKey: ['merch', 'product', id],
    queryFn: async () => (await api.get<Product>(`/products/${id}`)).data,
  });

/** Product photos need the access token, so they are fetched as blobs. */
export const usePhotoUrl = (productId: string, photoId: string | undefined) =>
  useQuery({
    queryKey: ['merch-photo', productId, photoId],
    queryFn: async () =>
      URL.createObjectURL(
        (await api.get<Blob>(`/products/${productId}/photos/${photoId}`, { responseType: 'blob' }))
          .data,
      ),
    enabled: !!photoId,
    staleTime: Infinity,
  }).data;

export interface ProductInput {
  name: string;
  description: string;
  price: number;
  costPrice: number;
  variants?: { name: string; stock: number }[];
}

export const useSaveProduct = (id?: string) =>
  useMerchMutation(async (input: ProductInput) =>
    id
      ? (await api.patch<Product>(`/products/${id}`, input)).data
      : (await api.post<Product>('/products', input)).data,
  );

export const useArchiveProduct = (id: string) =>
  useMerchMutation(() => api.post(`/products/${id}/archive`));

export const useAddVariant = (id: string) =>
  useMerchMutation((input: { name: string; stock: number }) =>
    api.post(`/products/${id}/variants`, input),
  );

export const useUploadPhoto = (id: string) =>
  useMerchMutation((file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api.post(`/products/${id}/photos`, form);
  });

export const useDeletePhoto = (id: string) =>
  useMerchMutation((photoId: string) => api.delete(`/products/${id}/photos/${photoId}`));

export const useRestock = () =>
  useMerchMutation(
    ({ variantId, ...input }: { variantId: string; quantity: number; note: string }) =>
      api.post(`/variants/${variantId}/restock`, input),
  );

export const useMovements = (productId: string, page: number) =>
  useQuery({
    queryKey: ['merch', 'movements', productId, page],
    queryFn: async () =>
      (
        await api.get<Paginated<Movement>>(`/products/${productId}/movements`, {
          params: { page, limit: 10 },
        })
      ).data,
    placeholderData: keepPreviousData,
  });

export const useSell = () =>
  useMerchMutation(
    (input: {
      variantId: string;
      quantity: number;
      unitPrice?: number;
      method: PaymentMethod;
      buyerName?: string;
    }) => api.post<Sale>('/sales', input),
  );

export const useSales = (query: DayRange & { page: number }) =>
  useQuery({
    queryKey: ['merch', 'sales', query],
    queryFn: async () =>
      (await api.get<Paginated<Sale>>('/sales', { params: { ...query, limit: 10 } })).data,
    placeholderData: keepPreviousData,
  });

export const useCancelSale = () =>
  useMerchMutation((saleId: string) => api.post(`/sales/${saleId}/cancel`));

export const useReport = (range: DayRange) =>
  useQuery({
    queryKey: ['merch', 'report', range],
    queryFn: async () => (await api.get<Report>('/merch/report', { params: range })).data,
  });

export const useDeposits = (page: number) =>
  useQuery({
    queryKey: ['merch', 'deposits', page],
    queryFn: async () =>
      (await api.get<Paginated<Deposit>>('/profit-deposits', { params: { page, limit: 10 } })).data,
    placeholderData: keepPreviousData,
  });

export const useCreateDeposit = () =>
  useMerchMutation((input: { depositedOn: string; amount: number; note: string; proof: File }) => {
    const form = new FormData();
    form.append('depositedOn', input.depositedOn);
    form.append('amount', String(input.amount));
    if (input.note) form.append('note', input.note);
    form.append('file', input.proof);
    return api.post<Deposit>('/profit-deposits', form);
  });

export function merchErrorMessage(error: unknown): string {
  return errorMessage(error, {
    400: 'Data tidak valid. Harga dan jumlah berupa bilangan bulat, nama varian berbeda, file sesuai jenisnya.',
    403: 'Kamu tidak punya akses untuk tindakan ini.',
    404: 'Data tidak ditemukan. Muat ulang halaman.',
    409: 'Tidak bisa diproses: stok tidak cukup, nama sudah dipakai, produk diarsipkan, foto sudah 3, atau sudah dibatalkan.',
    413: 'File terlalu besar.',
  });
}
