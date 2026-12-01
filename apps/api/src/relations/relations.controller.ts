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
  ApiNotFoundResponse,
  ApiPayloadTooLargeResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser, type AuthUser } from '../auth/current-user.decorator';
import { CheckPolicy } from '../policy/check-policy.decorator';
import { SingleFileInterceptor } from '../upload/file-interceptor';
import {
  CollaborationStatusDto,
  CreateAlumnusDto,
  CreateCollaborationDto,
  CreatePartnerDto,
  CreateRelationRequestDto,
  ListAlumniQueryDto,
  ListCollaborationsQueryDto,
  ListPartnersQueryDto,
  ListRelationRequestsQueryDto,
  RelationRequestStatusDto,
  UpdateAlumnusDto,
  UpdateCollaborationDto,
  UpdatePartnerDto,
} from './dto/relations.dto';
import { RelationsService } from './relations.service';

/** US-21.1: partners. Read by EA and BPH only, because they hold contact data. */
@ApiTags('relations')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid access token.' })
@Controller('partners')
export class PartnerController {
  constructor(private readonly relations: RelationsService) {}

  @Post()
  @CheckPolicy('relations:manage')
  @ApiBadRequestResponse({ description: 'Invalid fields.' })
  @ApiConflictResponse({ description: 'Another partner has this name.' })
  create(@Body() dto: CreatePartnerDto, @CurrentUser() user: AuthUser) {
    return this.relations.createPartner(user.userId, dto);
  }

  @Get()
  @CheckPolicy('relations:view')
  list(@Query() query: ListPartnersQueryDto) {
    return this.relations.listPartners(query);
  }

  @Get(':id')
  @CheckPolicy('relations:view')
  @ApiNotFoundResponse({ description: 'Unknown partner.' })
  detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.relations.partner(id);
  }

  @Patch(':id')
  @CheckPolicy('relations:manage')
  @ApiNotFoundResponse({ description: 'Unknown partner.' })
  @ApiConflictResponse({ description: 'Another partner has this name.' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePartnerDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.relations.updatePartner(id, user.userId, dto);
  }
}

/** US-21.2: alumni. A contact is stored only with consent. */
@ApiTags('relations')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid access token.' })
@Controller('alumni')
export class AlumnusController {
  constructor(private readonly relations: RelationsService) {}

  @Post()
  @CheckPolicy('relations:manage')
  @ApiBadRequestResponse({ description: 'Invalid fields, or a contact without consent.' })
  create(@Body() dto: CreateAlumnusDto, @CurrentUser() user: AuthUser) {
    return this.relations.createAlumnus(user.userId, dto);
  }

  @Get()
  @CheckPolicy('relations:view')
  list(@Query() query: ListAlumniQueryDto) {
    return this.relations.listAlumni(query);
  }

  @Get(':id')
  @CheckPolicy('relations:view')
  @ApiNotFoundResponse({ description: 'Unknown alumnus.' })
  detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.relations.alumnus(id);
  }

  @Patch(':id')
  @CheckPolicy('relations:manage')
  @ApiBadRequestResponse({ description: 'Invalid fields, or a contact without consent.' })
  @ApiNotFoundResponse({ description: 'Unknown alumnus.' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAlumnusDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.relations.updateAlumnus(id, user.userId, dto);
  }
}

/** US-21.3: collaborations with a partner or an alumnus, optionally for a proker. */
@ApiTags('relations')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid access token.' })
@Controller('collaborations')
export class CollaborationController {
  constructor(private readonly relations: RelationsService) {}

  @Post()
  @CheckPolicy('relations:manage')
  @ApiBadRequestResponse({ description: 'Invalid fields, or not exactly one counterpart.' })
  @ApiNotFoundResponse({ description: 'Unknown partner, alumnus or proker.' })
  create(@Body() dto: CreateCollaborationDto, @CurrentUser() user: AuthUser) {
    return this.relations.createCollaboration(user.userId, dto);
  }

  @Get()
  @CheckPolicy('relations:view')
  list(@Query() query: ListCollaborationsQueryDto) {
    return this.relations.listCollaborations(query);
  }

  @Get(':id')
  @CheckPolicy('relations:view')
  @ApiNotFoundResponse({ description: 'Unknown collaboration.' })
  detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.relations.collaboration(id);
  }

  @Patch(':id')
  @CheckPolicy('relations:manage')
  @ApiNotFoundResponse({ description: 'Unknown collaboration or proker.' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCollaborationDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.relations.updateCollaboration(id, user.userId, dto);
  }

  @Post(':id/status')
  @HttpCode(HttpStatus.OK)
  @CheckPolicy('relations:manage')
  @ApiNotFoundResponse({ description: 'Unknown collaboration.' })
  @ApiConflictResponse({ description: 'Not a next step from the current status.' })
  move(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CollaborationStatusDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.relations.moveCollaboration(id, user.userId, dto);
  }

  /** The MoU PDF travels in the multipart field `file`. */
  @Put(':id/mou')
  @CheckPolicy('relations:manage')
  @UseInterceptors(SingleFileInterceptor)
  @ApiConsumes('multipart/form-data')
  @ApiBadRequestResponse({ description: 'No file, or not a PDF.' })
  @ApiNotFoundResponse({ description: 'Unknown collaboration.' })
  @ApiPayloadTooLargeResponse({ description: 'File larger than 10 MB.' })
  setMou(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    return this.relations.setMou(id, user.userId, file);
  }

  @Get(':id/mou')
  @CheckPolicy('relations:view')
  @ApiNotFoundResponse({ description: 'Unknown collaboration, or no MoU.' })
  async mou(@Param('id', ParseUUIDPipe) id: string) {
    const { stream, ...headers } = await this.relations.mou(id);
    return new StreamableFile(stream, headers);
  }
}

/** US-21.4: EA's inbox of relation requests from every department. */
@ApiTags('relations')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid access token.' })
@Controller('relation-requests')
export class RelationRequestController {
  constructor(private readonly relations: RelationsService) {}

  @Get()
  @CheckPolicy('relations:view')
  list(@Query() query: ListRelationRequestsQueryDto) {
    return this.relations.listRequests(query);
  }

  @Get(':id')
  @CheckPolicy('relations:view')
  @ApiNotFoundResponse({ description: 'Unknown request.' })
  detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.relations.request(id);
  }

  @Post(':id/status')
  @HttpCode(HttpStatus.OK)
  @CheckPolicy('relations:manage')
  @ApiNotFoundResponse({ description: 'Unknown request or collaboration.' })
  @ApiConflictResponse({ description: 'Not a next step from the current status.' })
  move(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RelationRequestStatusDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.relations.moveRequest(id, user.userId, dto);
  }
}

/** US-21.4: a department files and follows its requests from the proker page. */
@ApiTags('relations')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid access token.' })
@Controller('prokers')
export class ProkerRelationRequestController {
  constructor(private readonly relations: RelationsService) {}

  @Post(':id/relation-requests')
  @CheckPolicy('relations:request', 'proker')
  @ApiBadRequestResponse({ description: 'Invalid fields, or a deadline that has passed.' })
  @ApiNotFoundResponse({ description: 'Unknown proker.' })
  create(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateRelationRequestDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.relations.createRequest(id, user.userId, dto);
  }

  @Get(':id/relation-requests')
  @CheckPolicy('relations:request-view', 'proker')
  @ApiNotFoundResponse({ description: 'Unknown proker.' })
  list(@Param('id', ParseUUIDPipe) id: string, @Query() query: ListRelationRequestsQueryDto) {
    return this.relations.listRequests(query, id);
  }
}
