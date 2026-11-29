import { BadRequestException, Injectable } from '@nestjs/common';
import { daysBefore, wibDay } from '../common/wib';
import { seesAllMeetings } from '../policy/domain/policy';
import { PolicyService } from '../policy/policy.service';
import { CalendarRepository } from './calendar.repository';
import { clashDays, rangeProblem } from './domain/calendar';
import type { CalendarQueryDto } from './dto/calendar-query.dto';

/** US-8.5: proker event days and meetings in one list, plus the cabinet-wide clash days. */
@Injectable()
export class CalendarService {
  constructor(
    private readonly repo: CalendarRepository,
    private readonly policy: PolicyService,
  ) {}

  async calendar(query: CalendarQueryDto, userId: string) {
    const from = wibDay(query.from);
    const to = wibDay(query.to);
    const problem = rangeProblem(from, to);
    if (problem) throw new BadRequestException(problem);
    // daysBefore with -1 is the next day: `to` is inclusive, the query bound is exclusive.
    const filter = { ...query, from, before: daysBefore(to, -1) };
    const actor = await this.policy.actorFor(userId);

    const [prokers, meetings, days] = await Promise.all([
      query.kind === 'MEETING' ? [] : this.repo.prokerEvents(filter),
      query.kind === 'PROKER'
        ? []
        : this.repo.meetingEvents(filter, seesAllMeetings(actor) ? null : userId),
      this.repo.prokerDays(filter.from, filter.before),
    ]);
    return {
      prokers,
      meetings,
      clashDays: clashDays(days),
    };
  }
}
