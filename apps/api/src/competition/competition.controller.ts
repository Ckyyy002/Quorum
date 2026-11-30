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
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiPayloadTooLargeResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser, type AuthUser } from '../auth/current-user.decorator';
import { CheckPolicy } from '../policy/check-policy.decorator';
import { PosterFileInterceptor } from '../upload/file-interceptor';
import { CompetitionService } from './competition.service';
import {
  CreateCompetitionDto,
  ListCompetitionsQueryDto,
  UpdateCompetitionDto,
} from './dto/competition.dto';

/** US-17 competitions. The poster travels in the multipart field `file`. */
@ApiTags('competition')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid access token.' })
@Controller('competitions')
export class CompetitionController {
  constructor(private readonly competitions: CompetitionService) {}

  @Post()
  @CheckPolicy('competition:manage')
  @UseInterceptors(PosterFileInterceptor)
  @ApiConsumes('multipart/form-data')
  @ApiCreatedResponse({ description: 'The new competition with its derived status.' })
  @ApiBadRequestResponse({ description: 'Invalid fields, a past deadline, or not an image.' })
  @ApiPayloadTooLargeResponse({ description: 'Poster larger than 2 MB.' })
  create(
    @Body() dto: CreateCompetitionDto,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    return this.competitions.create(user.userId, dto, file);
  }

  @Get()
  @CheckPolicy('competition:view')
  list(@Query() query: ListCompetitionsQueryDto) {
    return this.competitions.list(query);
  }

  @Get(':id')
  @CheckPolicy('competition:view')
  @ApiNotFoundResponse({ description: 'Unknown competition.' })
  detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.competitions.detail(id);
  }

  @Patch(':id')
  @CheckPolicy('competition:manage')
  @UseInterceptors(PosterFileInterceptor)
  @ApiConsumes('multipart/form-data')
  @ApiBadRequestResponse({ description: 'Invalid fields, a past deadline, or not an image.' })
  @ApiNotFoundResponse({ description: 'Unknown competition.' })
  @ApiPayloadTooLargeResponse({ description: 'Poster larger than 2 MB.' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCompetitionDto,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    return this.competitions.update(id, user.userId, dto, file);
  }

  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  @CheckPolicy('competition:manage')
  @ApiNotFoundResponse({ description: 'Unknown competition.' })
  @ApiConflictResponse({ description: 'Archived already.' })
  archive(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.competitions.archive(id, user.userId);
  }

  @Get(':id/poster')
  @CheckPolicy('competition:view')
  @ApiNotFoundResponse({ description: 'Unknown competition, or no poster.' })
  async poster(@Param('id', ParseUUIDPipe) id: string) {
    const { stream, ...headers } = await this.competitions.poster(id);
    return new StreamableFile(stream, headers);
  }
}
