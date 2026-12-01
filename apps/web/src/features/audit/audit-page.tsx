import { useState } from 'react';
import { Link } from 'react-router';
import { Pager } from '@/components/pager';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/features/auth/auth-context';
import { ErrorText, selectClass } from '@/features/org/org-forms';
import { formatDateTime } from '@/features/proker/labels';
import { cn } from '@/lib/utils';
import {
  auditErrorMessage,
  ENTITY_LABEL,
  seesAudit,
  useAuditLogs,
  type AuditEntity,
  type AuditEntry,
} from './audit-api';

const show = (v: unknown): string => {
  if (v === null || v === undefined || v === '') return '–';
  // Numbers, booleans and Json objects read fine as JSON; strings without the quotes.
  return typeof v === 'string' ? v : JSON.stringify(v);
};

/** Proker and documents have pages; a task is shown by its id (it may be deleted). */
function Subject({ e }: { e: AuditEntry }) {
  const label = `${ENTITY_LABEL[e.entity]} ${e.entityId.slice(-6)}`;
  if (e.entity === 'PROKER')
    return (
      <Link to={`/proker/${e.entityId}`} className="text-primary hover:underline">
        {label}
      </Link>
    );
  if (e.entity === 'DOCUMENT')
    return (
      <Link to={`/dokumen/${e.entityId}`} className="text-primary hover:underline">
        {label}
      </Link>
    );
  return <span>{label}</span>;
}

/** One line per changed field: before → after (a create shows only "after", a delete only "before"). */
function Changes({ e }: { e: AuditEntry }) {
  const keys = Object.keys(e.after ?? e.before ?? {});
  if (keys.length === 0) return null;
  return (
    <ul className="text-xs text-muted-foreground">
      {keys.map((k) => (
        <li key={k}>
          <span className="font-semibold">{k}</span>:{' '}
          {e.before && e.after
            ? `${show(e.before[k])} → ${show(e.after[k])}`
            : show((e.after ?? e.before)?.[k])}
        </li>
      ))}
    </ul>
  );
}

/** US-12.1: who changed which proker, task or document, filterable by actor, entity and day. */
export function AuditPage() {
  const { state } = useAuth();
  const [entity, setEntity] = useState<AuditEntity | ''>('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [actor, setActor] = useState<{ id: string; name: string } | null>(null);
  const [page, setPage] = useState(1);
  const allowed = state.status === 'authenticated' && seesAudit(state.user);
  const logs = useAuditLogs({
    page,
    ...(entity && { entity }),
    ...(from && { from }),
    ...(to && { to }),
    ...(actor && { actorId: actor.id }),
  });
  const filter =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setPage(1);
    };

  if (!allowed) return <ErrorText>Log audit hanya untuk BPH dan Admin.</ErrorText>;
  return (
    <section className="flex flex-col gap-5">
      <h1 className="text-3xl font-bold tracking-tight">Log audit</h1>
      <div className="flex flex-wrap items-end gap-2">
        <select
          aria-label="Entitas"
          className={cn(selectClass, 'w-auto')}
          value={entity}
          onChange={(e) => filter(setEntity)(e.target.value as AuditEntity | '')}
        >
          <option value="">Semua entitas</option>
          {(Object.keys(ENTITY_LABEL) as AuditEntity[]).map((k) => (
            <option key={k} value={k}>
              {ENTITY_LABEL[k]}
            </option>
          ))}
        </select>
        <label className="flex flex-col text-xs text-muted-foreground">
          Dari
          <Input
            type="date"
            className="h-9"
            value={from}
            onChange={(e) => filter(setFrom)(e.target.value)}
          />
        </label>
        <label className="flex flex-col text-xs text-muted-foreground">
          Sampai
          <Input
            type="date"
            className="h-9"
            value={to}
            onChange={(e) => filter(setTo)(e.target.value)}
          />
        </label>
        {actor && (
          <Button size="sm" variant="outline" onClick={() => filter(setActor)(null)}>
            Pelaku: {actor.name} ✕
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        Klik nama pelaku untuk menyaring perubahannya.
      </p>
      {logs.isError && <ErrorText>{auditErrorMessage(logs.error)}</ErrorText>}
      {logs.data?.data.length === 0 && (
        <p className="text-sm text-muted-foreground">Tidak ada perubahan untuk filter ini.</p>
      )}
      <ul className="flex flex-col gap-2">
        {logs.data?.data.map((e) => (
          <li
            key={e.id}
            className="flex flex-col gap-1 rounded-xl border border-border bg-card p-3 text-sm"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-muted-foreground">{formatDateTime(e.createdAt)}</span>
              <button
                type="button"
                className="font-semibold hover:underline"
                onClick={() => filter(setActor)(e.actor)}
              >
                {e.actor.name}
              </button>
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold">
                {e.action}
              </span>
              <Subject e={e} />
            </div>
            <Changes e={e} />
          </li>
        ))}
      </ul>
      <Pager meta={logs.data?.meta} onPage={setPage} />
    </section>
  );
}
