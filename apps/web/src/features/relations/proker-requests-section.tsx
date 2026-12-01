import { useState } from 'react';
import { Button } from '@/components/ui/button';
import type { Me } from '@/features/auth/auth-api';
import { ErrorText } from '@/features/org/org-forms';
import type { ProkerDetail } from '@/features/proker/proker-api';
import { RelationRequestForm } from './relations-forms';
import { RequestRow } from './relations-page';
import {
  isEa,
  relationsErrorMessage,
  seesRelations,
  useProkerRelationRequests,
} from './relations-api';

/**
 * US-21.4 on the proker page: the department, EA and BPH follow the requests (`relations:request-view`);
 * `canFile` is the Kadep/Sekdep of the department in the active period (`relations:request`).
 */
export function ProkerRequestsSection({
  proker,
  me,
  canFile,
}: {
  proker: ProkerDetail;
  me: Me;
  canFile: boolean;
}) {
  const visible = me.membership?.department?.id === proker.department.id || seesRelations(me);
  const list = useProkerRelationRequests(proker.id, visible);
  const [filing, setFiling] = useState(false);
  if (!visible) return null;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-bold">Permintaan relasi ke EA</h2>
        {canFile && !filing && (
          <Button variant="outline" onClick={() => setFiling(true)}>
            Ajukan permintaan
          </Button>
        )}
      </div>
      {filing && <RelationRequestForm prokerId={proker.id} onDone={() => setFiling(false)} />}
      {list.isError && <ErrorText>{relationsErrorMessage(list.error)}</ErrorText>}
      {list.data?.data.length === 0 && (
        <p className="text-sm text-muted-foreground">Belum ada permintaan relasi.</p>
      )}
      <ul className="flex flex-col gap-2">
        {list.data?.data.map((r) => (
          <RequestRow key={r.id} request={r} ea={isEa(me)} />
        ))}
      </ul>
    </div>
  );
}
