import { useState } from 'react';
import { Button } from '@/components/ui/button';
import type { Me } from '@/features/auth/auth-api';
import { ErrorText } from '@/features/org/org-forms';
import type { ProkerDetail } from '@/features/proker/proker-api';
import { designErrorMessage, isCreativeDesign, useProkerRequests } from './design-api';
import { DesignRequestForm, RequestRow } from './design-pages';

const BPH_GROUPS = ['KETUA', 'SEKJEN_BIDANG', 'SEKJEN_ADM', 'SEKJEN_KEU'];

/**
 * US-23.1 on the proker page: its department, Creative Design and BPH follow the requests (`design:view`);
 * `canAsk` is the PIC, the executing biro leads and the Kadep/Sekdep (`design:request`).
 */
export function ProkerDesignSection({
  proker,
  me,
  canAsk,
}: {
  proker: ProkerDetail;
  me: Me;
  canAsk: boolean;
}) {
  const visible =
    me.membership?.department?.id === proker.department.id ||
    isCreativeDesign(me) ||
    BPH_GROUPS.includes(me.membership?.roleGroup ?? '');
  const list = useProkerRequests(proker.id, visible);
  const [asking, setAsking] = useState(false);
  if (!visible) return null;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-bold">Permintaan desain ke CMI</h2>
        {canAsk && !asking && (
          <Button variant="outline" onClick={() => setAsking(true)}>
            Minta desain
          </Button>
        )}
      </div>
      {asking && <DesignRequestForm prokerId={proker.id} onDone={() => setAsking(false)} />}
      {list.isError && <ErrorText>{designErrorMessage(list.error)}</ErrorText>}
      {list.data?.data.length === 0 && (
        <p className="text-sm text-muted-foreground">Belum ada permintaan desain.</p>
      )}
      <ul className="flex flex-col gap-2">
        {list.data?.data.map((r) => (
          <RequestRow key={r.id} r={r} />
        ))}
      </ul>
    </div>
  );
}
