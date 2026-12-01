import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser, type AuthUser } from '../auth/current-user.decorator';
import { CheckPolicy } from '../policy/check-policy.decorator';
import { CreateOneOnOneDto, ListReportsQueryDto, SaveObjectiveScoresDto } from './dto/gdpf.dto';
import { ReportService } from './report.service';

/** US-24.4–24.6: objective scores, 1-on-1 notes and semester reports. */
@ApiTags('personalia')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid access token.' })
@ApiForbiddenResponse({ description: 'Not allowed for this role.' })
@Controller()
export class ReportController {
  constructor(private readonly reports: ReportService) {}

  /** Supporting data, objective scores, 1-on-1s and the report of one person. */
  @Get('assessments/:id/people/:membershipId')
  @CheckPolicy('gdpf:manage')
  @ApiNotFoundResponse({ description: 'Unknown assessment, or not a member of its period.' })
  person(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('membershipId', ParseUUIDPipe) membershipId: string,
  ) {
    return this.reports.person(id, membershipId);
  }

  @Put('assessments/:id/people/:membershipId/objective-scores')
  @CheckPolicy('gdpf:manage')
  @ApiBadRequestResponse({
    description: 'Not an active objective indicator, repeated, or outside 1–5.',
  })
  @ApiNotFoundResponse({ description: 'Unknown assessment, or not a member of its period.' })
  saveObjectiveScores(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('membershipId', ParseUUIDPipe) membershipId: string,
    @Body() dto: SaveObjectiveScoresDto,
  ) {
    return this.reports.saveObjectiveScores(id, membershipId, dto);
  }

  @Post('assessments/:id/people/:membershipId/one-on-ones')
  @CheckPolicy('gdpf:manage')
  @ApiBadRequestResponse({ description: 'Invalid fields or a day in the future.' })
  @ApiNotFoundResponse({ description: 'Unknown assessment, or not a member of its period.' })
  addOneOnOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('membershipId', ParseUUIDPipe) membershipId: string,
    @Body() dto: CreateOneOnOneDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.reports.addOneOnOne(user.userId, id, membershipId, dto);
  }

  @Get('me/one-on-ones')
  @CheckPolicy('gdpf:rate')
  myOneOnOnes(@CurrentUser() user: AuthUser) {
    return this.reports.myOneOnOnes(user.userId);
  }

  @Post('assessments/:id/people/:membershipId/report')
  @HttpCode(HttpStatus.OK)
  @CheckPolicy('gdpf:manage')
  @ApiNotFoundResponse({ description: 'Unknown assessment, or not a member of its period.' })
  @ApiConflictResponse({ description: 'No 1-on-1 recorded yet.' })
  publish(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('membershipId', ParseUUIDPipe) membershipId: string,
  ) {
    return this.reports.publish(id, membershipId);
  }

  @Get('assessments/:id/reports')
  @CheckPolicy('gdpf:reports')
  @ApiNotFoundResponse({ description: 'Unknown assessment.' })
  list(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ListReportsQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.reports.list(user.userId, id, query);
  }

  /** US-24.7: my published reports with anonymous comments and my 1-on-1 notes. */
  @Get('me/gdpf-reports')
  @CheckPolicy('gdpf:rate')
  myReports(@CurrentUser() user: AuthUser) {
    return this.reports.myReports(user.userId);
  }

  /** US-24.8: the ranking before Personalia confirms it. */
  @Get('assessments/:id/appreciation')
  @CheckPolicy('gdpf:manage')
  @ApiNotFoundResponse({ description: 'Unknown assessment.' })
  ranking(@Param('id', ParseUUIDPipe) id: string) {
    return this.reports.ranking(id);
  }

  @Post('assessments/:id/appreciation/confirm')
  @HttpCode(HttpStatus.OK)
  @CheckPolicy('gdpf:manage')
  @ApiNotFoundResponse({ description: 'Unknown assessment.' })
  @ApiConflictResponse({ description: 'No published report to rank.' })
  confirm(@Param('id', ParseUUIDPipe) id: string) {
    return this.reports.confirm(id);
  }

  /** US-24.8: the winners shown on every functionary's home page. */
  @Get('appreciation/latest')
  @CheckPolicy('gdpf:rate')
  latest() {
    return this.reports.latestAppreciation();
  }
}
