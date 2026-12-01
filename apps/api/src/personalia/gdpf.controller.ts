import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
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
import {
  CreateAssessmentDto,
  CreateAssignmentDto,
  CreateIndicatorDto,
  CreateSubValueDto,
  ListAssignmentsQueryDto,
  MemberSearchQueryDto,
  SaveRatingsDto,
  UpdateIndicatorDto,
  UpdateSubValueDto,
} from './dto/gdpf.dto';
import { GdpfService } from './gdpf.service';

/** US-24.1–24.3: Biro Personalia GDPF indicators, assessments and 360 ratings. */
@ApiTags('personalia')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid access token.' })
@ApiForbiddenResponse({ description: 'Not allowed for this role.' })
@Controller()
export class GdpfController {
  constructor(private readonly gdpf: GdpfService) {}

  @Get('gdpf/sub-values')
  @CheckPolicy('gdpf:rate')
  subValues() {
    return this.gdpf.subValues();
  }

  @Post('gdpf/sub-values')
  @CheckPolicy('gdpf:manage')
  @ApiConflictResponse({ description: 'An assessment is open, or the name is taken.' })
  createSubValue(@Body() dto: CreateSubValueDto) {
    return this.gdpf.createSubValue(dto);
  }

  @Patch('gdpf/sub-values/:id')
  @CheckPolicy('gdpf:manage')
  @ApiNotFoundResponse({ description: 'Unknown sub-value.' })
  @ApiConflictResponse({ description: 'An assessment is open, or the name is taken.' })
  updateSubValue(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateSubValueDto) {
    return this.gdpf.updateSubValue(id, dto);
  }

  @Post('gdpf/indicators')
  @CheckPolicy('gdpf:manage')
  @ApiNotFoundResponse({ description: 'Unknown sub-value.' })
  @ApiConflictResponse({ description: 'An assessment is open.' })
  createIndicator(@Body() dto: CreateIndicatorDto) {
    return this.gdpf.createIndicator(dto);
  }

  @Patch('gdpf/indicators/:id')
  @CheckPolicy('gdpf:manage')
  @ApiNotFoundResponse({ description: 'Unknown indicator.' })
  @ApiConflictResponse({ description: 'An assessment is open.' })
  updateIndicator(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateIndicatorDto) {
    return this.gdpf.updateIndicator(id, dto);
  }

  @Post('assessments')
  @CheckPolicy('gdpf:manage')
  @ApiBadRequestResponse({ description: 'A window in the past or reversed.' })
  @ApiConflictResponse({ description: 'Another assessment is not closed, or the name is taken.' })
  createAssessment(@Body() dto: CreateAssessmentDto) {
    return this.gdpf.createAssessment(dto);
  }

  /** Personalia, and Dept leads choosing which semester's reports to read. */
  @Get('assessments')
  @CheckPolicy('gdpf:reports')
  assessments() {
    return this.gdpf.assessments();
  }

  @Get('assessments/:id/assignments')
  @CheckPolicy('gdpf:manage')
  @ApiNotFoundResponse({ description: 'Unknown assessment.' })
  assignments(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ListAssignmentsQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.gdpf.assignments(user.userId, id, query);
  }

  /** Up to 20 active members whose name matches `q`, for the rater picker. */
  @Get('gdpf/members')
  @CheckPolicy('gdpf:manage')
  members(@Query() query: MemberSearchQueryDto) {
    return this.gdpf.members(query.q);
  }

  @Post('assessments/:id/assignments')
  @CheckPolicy('gdpf:manage')
  @ApiBadRequestResponse({ description: 'Self-rating, or not an active member of the period.' })
  @ApiNotFoundResponse({ description: 'Unknown assessment.' })
  @ApiConflictResponse({ description: 'Closed, or the rater already rates this person.' })
  addAssignment(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateAssignmentDto) {
    return this.gdpf.addAssignment(id, dto);
  }

  @Delete('assessment-assignments/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @CheckPolicy('gdpf:manage')
  @ApiNotFoundResponse({ description: 'Unknown assignment.' })
  @ApiConflictResponse({ description: 'Closed, or the rater has already answered.' })
  removeAssignment(@Param('id', ParseUUIDPipe) id: string) {
    return this.gdpf.removeAssignment(id);
  }

  @Get('me/assessment-assignments')
  @CheckPolicy('gdpf:rate')
  mine(@CurrentUser() user: AuthUser) {
    return this.gdpf.mine(user.userId);
  }

  @Put('assessment-assignments/:id/ratings')
  @CheckPolicy('gdpf:rate')
  @ApiBadRequestResponse({
    description: 'Not every active 360 indicator exactly once, or a score outside 1–5.',
  })
  @ApiNotFoundResponse({ description: 'Unknown assignment.' })
  @ApiConflictResponse({ description: 'The assessment is not open.' })
  saveRatings(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SaveRatingsDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.gdpf.saveRatings(user.userId, id, dto);
  }
}
