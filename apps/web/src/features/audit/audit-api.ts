import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { Me } from '@/features/auth/auth-api';
import type { Paginated } from '@/features/org/org-api';
import { api, errorMessage } from '@/lib/api';

export type AuditEntity = 'PROKER' | 'TASK' | 'DOCUMENT';
export const ENTITY_LABEL: Record<AuditEntity, string> = {
  PROKER: 'Proker',
  TASK: 'Tugas',
  DOCUMENT: 'Dokumen',
};

/** Same as `audit:view`: BPH and the Admin. Only hides the menu. */
export const seesAudit = (me: Me) =>
  me.isAdmin ||
  ['KETUA', 'SEKJEN_BIDANG', 'SEKJEN_ADM', 'SEKJEN_KEU'].includes(me.membership?.roleGroup ?? '');

/** apps/api/src/audit/audit.repository.ts `list()`. */
export interface AuditEntry {
  id: string;
  entity: AuditEntity;
  entityId: string;
  action: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  createdAt: string;
  actor: { id: string; name: string };
}

export interface AuditQuery {
  page: number;
  entity?: AuditEntity;
  actorId?: string;
  from?: string;
  to?: string;
}

export const useAuditLogs = (query: AuditQuery) =>
  useQuery({
    queryKey: ['audit', query],
    queryFn: async () =>
      (await api.get<Paginated<AuditEntry>>('/audit-logs', { params: { ...query, limit: 20 } }))
        .data,
    placeholderData: keepPreviousData,
  });

export const auditErrorMessage = (error: unknown) =>
  errorMessage(error, {
    400: 'Filter tidak valid.',
    403: 'Log audit hanya untuk BPH dan Admin.',
  });
