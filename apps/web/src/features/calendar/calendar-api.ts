import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { MeetingType } from '@/features/meeting/meeting-api';
import type { ProkerType } from '@/features/proker/proker-api';

export type CalendarKind = 'PROKER' | 'MEETING';

export interface CalendarQuery {
  from: string;
  to: string;
  kesekjenanId?: string;
  departmentId?: string;
  kind?: CalendarKind;
}

/** GET /calendar (apps/api/src/calendar/calendar.service.ts). */
export interface CalendarData {
  prokers: {
    id: string;
    name: string;
    type: ProkerType;
    eventDate: string;
    department: { id: string; name: string };
  }[];
  meetings: {
    id: string;
    title: string;
    type: MeetingType;
    startsAt: string;
    durationMin: number;
    location: string;
  }[];
  /** 00:00 WIB instants of days with more than one proker in the whole cabinet. */
  clashDays: string[];
}

export const useCalendar = (query: CalendarQuery) =>
  useQuery({
    queryKey: ['calendar', query],
    // Keeps the old month on screen while the next one loads, so the grid does not flash empty.
    placeholderData: keepPreviousData,
    queryFn: async () => (await api.get<CalendarData>('/calendar', { params: query })).data,
  });
