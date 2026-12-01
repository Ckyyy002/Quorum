import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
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
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiPayloadTooLargeResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser, type AuthUser } from '../auth/current-user.decorator';
import { CheckPolicy } from '../policy/check-policy.decorator';
import { SingleFileInterceptor } from '../upload/file-interceptor';
import {
  CreateDocumentationDto,
  CreatePublicationDto,
  EngagementDto,
  ListDocumentationQueryDto,
  PostPublicationDto,
  PublicationCalendarQueryDto,
  ReschedulePublicationDto,
} from './dto/publication.dto';
import { PublicationService } from './publication.service';

/** US-23.3–23.5: publishing approved designs through Biro Sosial Media, and CMI documentation. */
@ApiTags('design')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid access token.' })
@Controller()
export class PublicationController {
  constructor(private readonly publications: PublicationService) {}

  @Post('design-requests/:id/publications')
  @CheckPolicy('proker:view')
  @ApiBadRequestResponse({ description: 'Invalid fields or a schedule in the past.' })
  @ApiForbiddenResponse({ description: 'Not the requester of the design.' })
  @ApiNotFoundResponse({ description: 'Unknown design request.' })
  @ApiConflictResponse({ description: 'Design not approved, or already live on that platform.' })
  create(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreatePublicationDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.publications.create(user.userId, id, dto);
  }

  @Get('design-requests/:id/publications')
  @CheckPolicy('proker:view')
  @ApiNotFoundResponse({ description: 'Unknown design request.' })
  ofDesign(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.publications.ofDesign(user.userId, id);
  }

  @Get('publications')
  @CheckPolicy('publication:view')
  @ApiBadRequestResponse({ description: 'A range over 42 days or `to` before `from`.' })
  calendar(@Query() query: PublicationCalendarQueryDto) {
    return this.publications.calendar(query);
  }

  @Patch('publications/:id')
  @CheckPolicy('publication:process')
  @ApiBadRequestResponse({ description: 'A schedule in the past.' })
  @ApiNotFoundResponse({ description: 'Unknown publication.' })
  @ApiConflictResponse({ description: 'Already posted or cancelled.' })
  reschedule(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReschedulePublicationDto) {
    return this.publications.reschedule(id, dto.scheduledAt);
  }

  @Post('publications/:id/posted')
  @HttpCode(HttpStatus.OK)
  @CheckPolicy('publication:process')
  @ApiNotFoundResponse({ description: 'Unknown publication.' })
  @ApiConflictResponse({ description: 'Already posted or cancelled.' })
  post(@Param('id', ParseUUIDPipe) id: string, @Body() dto: PostPublicationDto) {
    return this.publications.post(id, dto.postLink);
  }

  @Post('publications/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @CheckPolicy('proker:view')
  @ApiForbiddenResponse({ description: 'Neither the requester nor Biro Sosial Media.' })
  @ApiNotFoundResponse({ description: 'Unknown publication.' })
  @ApiConflictResponse({ description: 'Already posted or cancelled.' })
  cancel(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.publications.cancel(user.userId, id);
  }

  @Put('publications/:id/engagement')
  @CheckPolicy('publication:process')
  @ApiNotFoundResponse({ description: 'Unknown publication.' })
  @ApiConflictResponse({ description: 'Not posted yet.' })
  engagement(@Param('id', ParseUUIDPipe) id: string, @Body() dto: EngagementDto) {
    return this.publications.engagement(id, dto);
  }

  /** A photo travels in the multipart field `file` (JPG/PNG ≤ 10 MB); a video as `videoLink`. */
  @Post('prokers/:id/documentation')
  @CheckPolicy('documentation:manage', 'proker')
  @UseInterceptors(SingleFileInterceptor)
  @ApiConsumes('multipart/form-data')
  @ApiBadRequestResponse({ description: 'Neither or both of photo and link, or a bad file.' })
  @ApiNotFoundResponse({ description: 'Unknown proker or design request.' })
  @ApiPayloadTooLargeResponse({ description: 'Photo larger than 10 MB.' })
  document(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateDocumentationDto,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    return this.publications.document(user.userId, id, dto, file);
  }

  @Get('prokers/:id/documentation')
  @CheckPolicy('documentation:view', 'proker')
  @ApiNotFoundResponse({ description: 'Unknown proker.' })
  documentation(@Param('id', ParseUUIDPipe) id: string, @Query() query: ListDocumentationQueryDto) {
    return this.publications.documentation(id, query);
  }

  @Get('documentation/:id/file')
  @CheckPolicy('proker:view')
  @ApiNotFoundResponse({ description: 'Unknown item, or a video link without a file.' })
  async photo(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    const { stream, ...headers } = await this.publications.photo(user.userId, id);
    return new StreamableFile(stream, headers);
  }
}
