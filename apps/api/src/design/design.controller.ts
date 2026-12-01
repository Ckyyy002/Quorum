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
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiConsumes,
  ApiNotFoundResponse,
  ApiPayloadTooLargeResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser, type AuthUser } from '../auth/current-user.decorator';
import { CheckPolicy } from '../policy/check-policy.decorator';
import { SingleFileInterceptor } from '../upload/file-interceptor';
import {
  CreateDesignRequestDto,
  DesignResultDto,
  ListDesignRequestsQueryDto,
  MoveDesignDto,
} from './dto/design.dto';
import { DesignService } from './design.service';

/** US-23.1, 23.2: design requests to Biro Creative Design. */
@ApiTags('design')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid access token.' })
@Controller()
export class DesignController {
  constructor(private readonly designs: DesignService) {}

  /** The optional brief attachment travels in the multipart field `file` (≤ 10 MB). */
  @Post('prokers/:id/design-requests')
  @CheckPolicy('design:request', 'proker')
  @UseInterceptors(SingleFileInterceptor)
  @ApiConsumes('multipart/form-data')
  @ApiBadRequestResponse({ description: 'Invalid fields, a deadline under 3 days, or a bad file.' })
  @ApiNotFoundResponse({ description: 'Unknown proker.' })
  @ApiPayloadTooLargeResponse({ description: 'Attachment larger than 10 MB.' })
  create(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateDesignRequestDto,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    return this.designs.create(id, user.userId, dto, file);
  }

  @Get('prokers/:id/design-requests')
  @CheckPolicy('design:view', 'proker')
  @ApiNotFoundResponse({ description: 'Unknown proker.' })
  ofProker(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ListDesignRequestsQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.designs.ofProker(user.userId, id, query);
  }

  @Get('design-requests')
  @CheckPolicy('design:process')
  queue(@Query() query: ListDesignRequestsQueryDto) {
    return this.designs.queue(query);
  }

  @Get('me/design-requests')
  @CheckPolicy('proker:view')
  mine(@Query() query: ListDesignRequestsQueryDto, @CurrentUser() user: AuthUser) {
    return this.designs.mine(user.userId, query);
  }

  @Get('design-designers')
  @CheckPolicy('design:process')
  designers() {
    return this.designs.designers();
  }

  @Get('design-requests/:id')
  @CheckPolicy('proker:view')
  @ApiNotFoundResponse({ description: 'Unknown request.' })
  detail(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.designs.detail(user.userId, id);
  }

  @Post('design-requests/:id/status')
  @HttpCode(HttpStatus.OK)
  @CheckPolicy('proker:view')
  @ApiBadRequestResponse({ description: 'No designer to accept, or a missing reason / note.' })
  @ApiNotFoundResponse({ description: 'Unknown request.' })
  @ApiConflictResponse({ description: 'Not a next step, a third revision, or no result yet.' })
  move(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MoveDesignDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.designs.move(user.userId, id, dto);
  }

  /** The result file travels in the multipart field `file` (≤ 10 MB); `resultLink` for a video. */
  @Put('design-requests/:id/result')
  @CheckPolicy('design:process')
  @UseInterceptors(SingleFileInterceptor)
  @ApiConsumes('multipart/form-data')
  @ApiBadRequestResponse({ description: 'Neither a file nor a link, or a bad file.' })
  @ApiNotFoundResponse({ description: 'Unknown request.' })
  @ApiConflictResponse({ description: 'The request is not being worked on.' })
  @ApiPayloadTooLargeResponse({ description: 'File larger than 10 MB.' })
  setResult(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DesignResultDto,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    return this.designs.setResult(user.userId, id, dto, file);
  }

  @Get('design-requests/:id/brief')
  @CheckPolicy('proker:view')
  @ApiNotFoundResponse({ description: 'Unknown request, or no attachment.' })
  async brief(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    const { stream, ...headers } = await this.designs.file(user.userId, id, 'brief');
    return new StreamableFile(stream, headers);
  }

  @Get('design-requests/:id/result')
  @CheckPolicy('proker:view')
  @ApiNotFoundResponse({ description: 'Unknown request, or no result file.' })
  async result(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    const { stream, ...headers } = await this.designs.file(user.userId, id, 'result');
    return new StreamableFile(stream, headers);
  }
}
