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
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiConsumes,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiPayloadTooLargeResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser, type AuthUser } from '../auth/current-user.decorator';
import { PaginationQueryDto } from '../common/pagination';
import { CheckPolicy } from '../policy/check-policy.decorator';
import { ImageFileInterceptor } from '../upload/file-interceptor';
import {
  CreateInternalEventDto,
  EventCheckInDto,
  ListInternalEventsQueryDto,
  UpdateInternalEventDto,
} from './dto/internal-event.dto';
import { InternalEventService } from './internal-event.service';

/** US-20 internal events of Departemen IA. The poster travels in the multipart field `file`. */
@ApiTags('internal-event')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid access token.' })
@Controller('internal-events')
export class InternalEventController {
  constructor(private readonly events: InternalEventService) {}

  @Post()
  @CheckPolicy('internal-event:manage')
  @UseInterceptors(ImageFileInterceptor)
  @ApiConsumes('multipart/form-data')
  @ApiBadRequestResponse({ description: 'Invalid fields, a bad schedule, or not an image.' })
  @ApiPayloadTooLargeResponse({ description: 'Poster larger than 2 MB.' })
  create(
    @Body() dto: CreateInternalEventDto,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    return this.events.create(user.userId, dto, file);
  }

  @Get()
  @CheckPolicy('internal-event:view')
  list(@Query() query: ListInternalEventsQueryDto, @CurrentUser() user: AuthUser) {
    return this.events.list(user.userId, query);
  }

  @Get(':id')
  @CheckPolicy('internal-event:view')
  @ApiNotFoundResponse({ description: 'Unknown event, or a draft (outside IA).' })
  detail(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.events.detail(user.userId, id);
  }

  @Patch(':id')
  @CheckPolicy('internal-event:manage')
  @UseInterceptors(ImageFileInterceptor)
  @ApiConsumes('multipart/form-data')
  @ApiNotFoundResponse({ description: 'Unknown event.' })
  @ApiConflictResponse({ description: 'Quota below the people already registered.' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateInternalEventDto,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    return this.events.update(id, user.userId, dto, file);
  }

  @Post(':id/publish')
  @HttpCode(HttpStatus.OK)
  @CheckPolicy('internal-event:publish')
  @ApiNotFoundResponse({ description: 'Unknown event.' })
  @ApiConflictResponse({ description: 'Published already.' })
  publish(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.events.publish(id, user.userId);
  }

  @Get(':id/poster')
  @CheckPolicy('internal-event:view')
  @ApiNotFoundResponse({ description: 'Unknown event, or no poster.' })
  async poster(@Param('id', ParseUUIDPipe) id: string) {
    const { stream, ...headers } = await this.events.poster(id);
    return new StreamableFile(stream, headers);
  }

  /** US-20.2: register myself. */
  @Post(':id/registrations')
  @HttpCode(HttpStatus.OK)
  @CheckPolicy('internal-event:view')
  @ApiForbiddenResponse({ description: 'Outside the audience.' })
  @ApiNotFoundResponse({ description: 'Unknown event, or a draft.' })
  @ApiConflictResponse({ description: 'Registration closed, event full, or registered already.' })
  register(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.events.register(user.userId, id);
  }

  @Delete(':id/registrations/me')
  @CheckPolicy('internal-event:view')
  @ApiNotFoundResponse({ description: 'Not registered.' })
  @ApiConflictResponse({ description: 'After the registration deadline.' })
  cancel(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.events.cancel(user.userId, id);
  }

  @Get(':id/registrations')
  @CheckPolicy('internal-event:manage')
  @ApiNotFoundResponse({ description: 'Unknown event.' })
  registrations(@Param('id', ParseUUIDPipe) id: string, @Query() query: PaginationQueryDto) {
    return this.events.registrations(id, query);
  }

  @Post(':id/attendance/open')
  @HttpCode(HttpStatus.OK)
  @CheckPolicy('internal-event:manage')
  @ApiConflictResponse({ description: 'A draft, or more than 30 minutes before the start.' })
  open(@Param('id', ParseUUIDPipe) id: string) {
    return this.events.openAttendance(id);
  }

  @Post(':id/attendance/close')
  @HttpCode(HttpStatus.OK)
  @CheckPolicy('internal-event:manage')
  close(@Param('id', ParseUUIDPipe) id: string) {
    return this.events.closeAttendance(id);
  }

  @Get(':id/attendance/token')
  @CheckPolicy('internal-event:manage')
  @ApiConflictResponse({ description: 'Attendance is not open.' })
  token(@Param('id', ParseUUIDPipe) id: string) {
    return this.events.token(id);
  }

  @Post(':id/check-in')
  @HttpCode(HttpStatus.OK)
  @CheckPolicy('internal-event:view')
  @ApiBadRequestResponse({
    description: 'Attendance closed, or the QR code is invalid or expired.',
  })
  @ApiForbiddenResponse({ description: 'Not registered for the event.' })
  @ApiConflictResponse({ description: 'Checked in already.' })
  checkIn(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EventCheckInDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.events.checkIn(user.userId, id, dto.token);
  }

  @Get(':id/attendance/recap')
  @CheckPolicy('internal-event:manage')
  recap(@Param('id', ParseUUIDPipe) id: string) {
    return this.events.recap(id);
  }
}
