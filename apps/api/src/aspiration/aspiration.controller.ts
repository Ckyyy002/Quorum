import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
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
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiPayloadTooLargeResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser, type AuthUser } from '../auth/current-user.decorator';
import { CheckPolicy } from '../policy/check-policy.decorator';
import { AspirationFileInterceptor } from '../upload/file-interceptor';
import { AspirationService } from './aspiration.service';
import {
  CreateAspirationDto,
  HideAspirationDto,
  ListAspirationsQueryDto,
  RespondAspirationDto,
  TrackingCodeParamDto,
} from './dto/aspiration.dto';

/** US-16 aspirations. Static paths come before `aspirations/:id` so they are not read as an id. */
@ApiTags('aspiration')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid access token.' })
@Controller()
export class AspirationController {
  constructor(private readonly aspirations: AspirationService) {}

  /** US-16.1. The response carries the tracking code; an anonymous author must keep it. */
  @Post('aspirations')
  @CheckPolicy('aspiration:use')
  @UseInterceptors(AspirationFileInterceptor)
  @ApiConsumes('multipart/form-data')
  @ApiCreatedResponse({ description: 'The new RECEIVED aspiration with its tracking code.' })
  @ApiBadRequestResponse({ description: 'Invalid fields, or file type not allowed.' })
  @ApiPayloadTooLargeResponse({ description: 'File larger than 5 MB.' })
  @ApiTooManyRequestsResponse({ description: 'Already 3 aspirations today (WIB).' })
  submit(
    @Body() dto: CreateAspirationDto,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    return this.aspirations.submit(user.userId, dto, file);
  }

  /** US-16.3: never the author; SW also sees hidden ones. */
  @Get('aspirations')
  @CheckPolicy('aspiration:use')
  list(@Query() query: ListAspirationsQueryDto, @CurrentUser() user: AuthUser) {
    return this.aspirations.list(user.userId, query);
  }

  @Get('aspirations/stats')
  @CheckPolicy('aspiration:use')
  stats() {
    return this.aspirations.stats();
  }

  /** US-16.4: anonymous aspirations are followed by code. */
  @Get('aspirations/track/:code')
  @CheckPolicy('aspiration:use')
  @ApiNotFoundResponse({ description: 'Unknown code, or the aspiration was hidden.' })
  track(@Param() params: TrackingCodeParamDto) {
    return this.aspirations.track(params.code);
  }

  @Get('me/aspirations')
  @CheckPolicy('aspiration:use')
  mine(@Query() query: ListAspirationsQueryDto, @CurrentUser() user: AuthUser) {
    return this.aspirations.mine(user.userId, query);
  }

  @Get('aspirations/:id')
  @CheckPolicy('aspiration:use')
  @ApiNotFoundResponse({ description: 'Unknown, or hidden (outside SW).' })
  detail(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.aspirations.detail(user.userId, id);
  }

  /** US-16.2: Departemen SW only. */
  @Post('aspirations/:id/responses')
  @HttpCode(HttpStatus.OK)
  @CheckPolicy('aspiration:manage')
  @ApiNotFoundResponse({ description: 'Unknown aspiration.' })
  @ApiConflictResponse({ description: 'Move not allowed from the current status.' })
  respond(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RespondAspirationDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.aspirations.respond(id, dto, user.userId);
  }

  @Post('aspirations/:id/hide')
  @HttpCode(HttpStatus.OK)
  @CheckPolicy('aspiration:manage')
  @ApiNotFoundResponse({ description: 'Unknown aspiration.' })
  @ApiConflictResponse({ description: 'Hidden already.' })
  hide(@Param('id', ParseUUIDPipe) id: string, @Body() dto: HideAspirationDto) {
    return this.aspirations.hide(id, dto.reason);
  }

  @Get('aspirations/:id/file')
  @CheckPolicy('aspiration:use')
  @ApiNotFoundResponse({ description: 'Unknown aspiration, hidden, or no attachment.' })
  async file(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    const { stream, ...headers } = await this.aspirations.file(user.userId, id);
    return new StreamableFile(stream, headers);
  }
}
