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
import { ImageFileInterceptor } from '../upload/file-interceptor';
import { CommunityService } from './community.service';
import {
  CreateCommunityDto,
  CreateCommunityEventDto,
  ListCommunitiesQueryDto,
  ListCommunityEventsQueryDto,
  UpdateCommunityDto,
  UpdateCommunityEventDto,
} from './dto/community.dto';

/** US-18.1: communities. The logo travels in the multipart field `file`. */
@ApiTags('community')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid access token.' })
@Controller('communities')
export class CommunityController {
  constructor(private readonly communities: CommunityService) {}

  @Post()
  @CheckPolicy('community:manage')
  @UseInterceptors(ImageFileInterceptor)
  @ApiConsumes('multipart/form-data')
  @ApiBadRequestResponse({ description: 'Invalid fields, or the logo is not an image.' })
  @ApiConflictResponse({ description: 'Another community has this name.' })
  @ApiPayloadTooLargeResponse({ description: 'Logo larger than 2 MB.' })
  create(
    @Body() dto: CreateCommunityDto,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    return this.communities.createCommunity(user.userId, dto, file);
  }

  @Get()
  @CheckPolicy('community:view')
  list(@Query() query: ListCommunitiesQueryDto) {
    return this.communities.listCommunities(query);
  }

  @Get(':id')
  @CheckPolicy('community:view')
  @ApiNotFoundResponse({ description: 'Unknown community.' })
  detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.communities.community(id);
  }

  @Patch(':id')
  @CheckPolicy('community:manage')
  @UseInterceptors(ImageFileInterceptor)
  @ApiConsumes('multipart/form-data')
  @ApiNotFoundResponse({ description: 'Unknown community.' })
  @ApiConflictResponse({ description: 'Another community has this name.' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCommunityDto,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    return this.communities.updateCommunity(id, user.userId, dto, file);
  }

  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  @CheckPolicy('community:manage')
  @ApiNotFoundResponse({ description: 'Unknown community.' })
  @ApiConflictResponse({ description: 'Archived already.' })
  archive(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.communities.archiveCommunity(id, user.userId);
  }

  @Get(':id/logo')
  @CheckPolicy('community:view')
  @ApiNotFoundResponse({ description: 'Unknown community, or no logo.' })
  async logo(@Param('id', ParseUUIDPipe) id: string) {
    const { stream, ...headers } = await this.communities.logo(id);
    return new StreamableFile(stream, headers);
  }
}

/** US-18.2, 18.3: community events. The poster travels in the multipart field `file`. */
@ApiTags('community')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid access token.' })
@Controller('community-events')
export class CommunityEventController {
  constructor(private readonly communities: CommunityService) {}

  @Post()
  @CheckPolicy('community:manage')
  @UseInterceptors(ImageFileInterceptor)
  @ApiConsumes('multipart/form-data')
  @ApiBadRequestResponse({ description: 'Invalid fields, a bad schedule, or not an image.' })
  @ApiNotFoundResponse({ description: 'Unknown community.' })
  @ApiConflictResponse({ description: 'The community is archived.' })
  @ApiPayloadTooLargeResponse({ description: 'Poster larger than 2 MB.' })
  create(
    @Body() dto: CreateCommunityEventDto,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    return this.communities.createEvent(user.userId, dto, file);
  }

  @Get()
  @CheckPolicy('community:view')
  list(@Query() query: ListCommunityEventsQueryDto) {
    return this.communities.listEvents(query);
  }

  @Get(':id')
  @CheckPolicy('community:view')
  @ApiNotFoundResponse({ description: 'Unknown event.' })
  detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.communities.event(id);
  }

  @Patch(':id')
  @CheckPolicy('community:manage')
  @UseInterceptors(ImageFileInterceptor)
  @ApiConsumes('multipart/form-data')
  @ApiBadRequestResponse({ description: 'Invalid fields or a bad schedule.' })
  @ApiNotFoundResponse({ description: 'Unknown event.' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCommunityEventDto,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    return this.communities.updateEvent(id, user.userId, dto, file);
  }

  @Get(':id/poster')
  @CheckPolicy('community:view')
  @ApiNotFoundResponse({ description: 'Unknown event, or no poster.' })
  async poster(@Param('id', ParseUUIDPipe) id: string) {
    const { stream, ...headers } = await this.communities.poster(id);
    return new StreamableFile(stream, headers);
  }
}
