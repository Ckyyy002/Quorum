import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser, type AuthUser } from '../auth/current-user.decorator';
import { CheckPolicy } from '../policy/check-policy.decorator';
import { CalendarService } from './calendar.service';
import { CalendarQueryDto } from './dto/calendar-query.dto';

@ApiTags('calendar')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid access token.' })
@Controller('calendar')
export class CalendarController {
  constructor(private readonly calendar: CalendarService) {}

  /** US-8.5: proker events for every member; meetings for invitees, or all for the Ketua and Sekjen Adm. */
  @Get()
  @CheckPolicy('calendar:view')
  @ApiBadRequestResponse({ description: 'Bad day, to before from, or more than 42 days.' })
  @ApiForbiddenResponse({ description: 'No membership in the active period (guest).' })
  list(@Query() query: CalendarQueryDto, @CurrentUser() user: AuthUser) {
    return this.calendar.calendar(query, user.userId);
  }
}
