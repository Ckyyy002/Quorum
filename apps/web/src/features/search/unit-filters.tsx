import { Input } from '@/components/ui/input';
import { selectClass } from '@/features/org/org-forms';
import { usePeriods, useStructure } from '@/features/org/org-api';
import { FilterField, filterControlClass } from './filter-bar';

/** Mirrors the API's EventRangeQueryDto (apps/api/src/common/event-range.dto.ts). */
export interface UnitFilterValues {
  kesekjenanId?: string;
  departmentId?: string;
  eventFrom?: string;
  eventTo?: string;
}

/**
 * Kesekjenan, department and event-day range (US-8.1, 8.2, 8.4). Options come from the active period's
 * structure, which every member may read; picking a kesekjenan narrows the department list.
 */
export function UnitFilters(props: {
  value: UnitFilterValues;
  onChange: (patch: UnitFilterValues) => void;
  /** The calendar picks its days itself, so it leaves the event-day range out. */
  eventRange?: boolean;
}) {
  const active = usePeriods().data?.find((p) => p.isActive);
  const structure = useStructure(active?.id).data;
  const { value } = props;
  const kesekjenan = structure?.kesekjenan ?? [];
  const departments = kesekjenan
    .filter((k) => !value.kesekjenanId || k.id === value.kesekjenanId)
    .flatMap((k) => k.departments);

  return (
    <>
      <FilterField label="Kesekjenan">
        <select
          className={selectClass}
          value={value.kesekjenanId ?? ''}
          // A department from another kesekjenan would match nothing, so it is cleared too.
          onChange={(e) =>
            props.onChange({ kesekjenanId: e.target.value || undefined, departmentId: undefined })
          }
        >
          <option value="">Semua kesekjenan</option>
          {kesekjenan.map((k) => (
            <option key={k.id} value={k.id}>
              {k.name}
            </option>
          ))}
        </select>
      </FilterField>
      <FilterField label="Departemen">
        <select
          className={selectClass}
          value={value.departmentId ?? ''}
          onChange={(e) => props.onChange({ departmentId: e.target.value || undefined })}
        >
          <option value="">Semua departemen</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </FilterField>
      {props.eventRange !== false && (
        <>
          <FilterField label="Acara dari">
            <Input
              type="date"
              className={filterControlClass}
              value={value.eventFrom ?? ''}
              onChange={(e) => props.onChange({ eventFrom: e.target.value || undefined })}
            />
          </FilterField>
          <FilterField label="Acara sampai">
            <Input
              type="date"
              className={filterControlClass}
              value={value.eventTo ?? ''}
              onChange={(e) => props.onChange({ eventTo: e.target.value || undefined })}
            />
          </FilterField>
        </>
      )}
    </>
  );
}
