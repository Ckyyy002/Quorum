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
import { PaginationQueryDto } from '../common/pagination';
import { CheckInDto } from '../meeting/dto/attendance.dto';
import { CheckPolicy } from '../policy/check-policy.decorator';
import {
  CreateProgramDto,
  CreateSessionDto,
  DecisionDto,
  ListProgramsQueryDto,
  UpdateProgramDto,
  UpdateSessionDto,
} from './dto/program.dto';
import { ProgramService } from './program.service';

/** US-15.1, 15.2, 15.4: programs, registering for them, and my progress. */
@ApiTags('program')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid access token.' })
@Controller('programs')
export class ProgramController {
  constructor(private readonly programs: ProgramService) {}

  @Post()
  @CheckPolicy('program:manage')
  @ApiBadRequestResponse({ description: 'Invalid fields, or the window closes before it opens.' })
  create(@Body() dto: CreateProgramDto, @CurrentUser() user: AuthUser) {
    return this.programs.create(user.userId, dto);
  }

  @Get()
  @CheckPolicy('program:view')
  list(@Query() query: ListProgramsQueryDto, @CurrentUser() user: AuthUser) {
    return this.programs.list(user.userId, query);
  }

  @Get(':id')
  @CheckPolicy('program:view')
  @ApiNotFoundResponse({ description: 'Unknown program, or a draft for someone outside SRD.' })
  detail(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.programs.detail(user.userId, id);
  }

  @Patch(':id')
  @CheckPolicy('program:manage')
  @ApiNotFoundResponse({ description: 'Unknown program.' })
  @ApiConflictResponse({ description: 'Closed program, or a quota below the seats taken.' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProgramDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.programs.update(id, user.userId, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @CheckPolicy('program:manage')
  @ApiNotFoundResponse({ description: 'Unknown program.' })
  @ApiConflictResponse({ description: 'Somebody registered; close it instead.' })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.programs.remove(id);
  }

  @Post(':id/publish')
  @HttpCode(HttpStatus.OK)
  @CheckPolicy('program:publish')
  @ApiConflictResponse({ description: 'Not a draft.' })
  publish(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.programs.publish(id, user.userId);
  }

  @Post(':id/close')
  @HttpCode(HttpStatus.OK)
  @CheckPolicy('program:publish')
  @ApiConflictResponse({ description: 'Not published.' })
  close(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.programs.close(id, user.userId);
  }

  @Post(':id/sessions')
  @CheckPolicy('program:manage')
  @ApiBadRequestResponse({ description: 'End before start, or already over.' })
  @ApiNotFoundResponse({ description: 'Unknown program.' })
  @ApiConflictResponse({ description: 'The program is closed.' })
  addSession(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateSessionDto) {
    return this.programs.addSession(id, dto);
  }

  @Post(':id/registrations')
  @CheckPolicy('program:view')
  @ApiNotFoundResponse({ description: 'Unknown or draft program.' })
  @ApiForbiddenResponse({ description: 'Not in the target batches.' })
  @ApiConflictResponse({ description: 'Window not open, full, or registered already.' })
  register(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.programs.register(user.userId, id);
  }

  @Delete(':id/registrations/me')
  @CheckPolicy('program:view')
  @ApiNotFoundResponse({ description: 'Not registered.' })
  @ApiConflictResponse({ description: 'The window has closed.' })
  cancel(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.programs.cancel(user.userId, id);
  }

  @Get(':id/registrations')
  @CheckPolicy('program:manage')
  @ApiNotFoundResponse({ description: 'Unknown program.' })
  registrations(@Param('id', ParseUUIDPipe) id: string, @Query() query: PaginationQueryDto) {
    return this.programs.registrations(id, query);
  }

  @Get(':id/me')
  @CheckPolicy('program:view')
  @ApiNotFoundResponse({ description: 'Unknown program, or not registered.' })
  mine(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.programs.mine(user.userId, id);
  }
}

/** US-15.3: sessions and their QR attendance. */
@ApiTags('program')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid access token.' })
@Controller('program-sessions')
export class ProgramSessionController {
  constructor(private readonly programs: ProgramService) {}

  @Patch(':id')
  @CheckPolicy('program:manage')
  @ApiBadRequestResponse({ description: 'End before start, or already over.' })
  @ApiNotFoundResponse({ description: 'Unknown session.' })
  @ApiConflictResponse({ description: 'The program is closed.' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateSessionDto) {
    return this.programs.updateSession(id, dto);
  }

  @Post(':id/attendance/open')
  @HttpCode(HttpStatus.OK)
  @CheckPolicy('program:manage')
  @ApiConflictResponse({ description: 'Not published, or more than 30 minutes before the start.' })
  open(@Param('id', ParseUUIDPipe) id: string) {
    return this.programs.openAttendance(id);
  }

  @Post(':id/attendance/close')
  @HttpCode(HttpStatus.OK)
  @CheckPolicy('program:manage')
  close(@Param('id', ParseUUIDPipe) id: string) {
    return this.programs.closeAttendance(id);
  }

  @Get(':id/attendance/token')
  @CheckPolicy('program:manage')
  @ApiConflictResponse({ description: 'Attendance is not open.' })
  token(@Param('id', ParseUUIDPipe) id: string) {
    return this.programs.token(id);
  }

  @Post(':id/check-in')
  @HttpCode(HttpStatus.OK)
  @CheckPolicy('program:view')
  @ApiBadRequestResponse({
    description: 'Attendance closed, or the QR code is invalid or expired.',
  })
  @ApiForbiddenResponse({ description: 'Not an accepted participant.' })
  @ApiConflictResponse({ description: 'Checked in already.' })
  checkIn(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CheckInDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.programs.checkIn(user.userId, id, dto.token);
  }
}

/** US-15.3: selection on a selective program. */
@ApiTags('program')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid access token.' })
@Controller('program-registrations')
export class ProgramRegistrationController {
  constructor(private readonly programs: ProgramService) {}

  @Post(':id/decision')
  @HttpCode(HttpStatus.OK)
  @CheckPolicy('program:manage')
  @ApiNotFoundResponse({ description: 'Unknown registration.' })
  @ApiConflictResponse({ description: 'Not a selective program, or decided already.' })
  decide(@Param('id', ParseUUIDPipe) id: string, @Body() dto: DecisionDto) {
    return this.programs.decide(id, dto);
  }
}
