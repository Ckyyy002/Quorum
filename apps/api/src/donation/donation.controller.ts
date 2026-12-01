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
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiPayloadTooLargeResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser, type AuthUser } from '../auth/current-user.decorator';
import { PaginationQueryDto } from '../common/pagination';
import { CheckPolicy } from '../policy/check-policy.decorator';
import { ImageFileInterceptor, SingleFileInterceptor } from '../upload/file-interceptor';
import {
  CreateDisbursementDto,
  CreateDonationDto,
  CreateDriveDto,
  DonationDecisionDto,
  ListDonationsQueryDto,
  ListDrivesQueryDto,
  UpdateDriveDto,
} from './dto/donation.dto';
import { DonationService } from './donation.service';

/** US-22.1, 22.2, 22.4, 22.5: drives, reporting a donation, disbursements and the transparency report. */
@ApiTags('donation')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid access token.' })
@Controller('donation-drives')
export class DonationDriveController {
  constructor(private readonly donations: DonationService) {}

  @Post()
  @CheckPolicy('donation:manage')
  @UseInterceptors(ImageFileInterceptor)
  @ApiConsumes('multipart/form-data')
  @ApiBadRequestResponse({
    description: 'Invalid fields, a period ending before it starts, or not an image.',
  })
  @ApiPayloadTooLargeResponse({ description: 'Poster larger than 2 MB.' })
  create(
    @Body() dto: CreateDriveDto,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    return this.donations.createDrive(user.userId, dto, file);
  }

  @Get()
  @CheckPolicy('donation:view')
  list(@Query() query: ListDrivesQueryDto) {
    return this.donations.listDrives(query);
  }

  @Get(':id')
  @CheckPolicy('donation:view')
  @ApiNotFoundResponse({ description: 'Unknown drive.' })
  detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.donations.drive(id);
  }

  @Patch(':id')
  @CheckPolicy('donation:manage')
  @UseInterceptors(ImageFileInterceptor)
  @ApiConsumes('multipart/form-data')
  @ApiNotFoundResponse({ description: 'Unknown drive.' })
  @ApiConflictResponse({ description: 'The drive is closed.' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDriveDto,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    return this.donations.updateDrive(id, user.userId, dto, file);
  }

  @Post(':id/close')
  @HttpCode(HttpStatus.OK)
  @CheckPolicy('donation:manage')
  @ApiConflictResponse({ description: 'Closed already.' })
  close(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.donations.closeDrive(id, user.userId);
  }

  @Get(':id/poster')
  @CheckPolicy('donation:view')
  @ApiNotFoundResponse({ description: 'Unknown drive, or no poster.' })
  async poster(@Param('id', ParseUUIDPipe) id: string) {
    const { stream, ...headers } = await this.donations.poster(id);
    return new StreamableFile(stream, headers);
  }

  /** The transfer proof (JPG/PNG/PDF ≤ 2 MB) travels in the multipart field `file`. */
  @Post(':id/donations')
  @CheckPolicy('donation:view')
  @UseInterceptors(ImageFileInterceptor)
  @ApiConsumes('multipart/form-data')
  @ApiBadRequestResponse({
    description: 'No proof, wrong file type, missing name, or a future transfer.',
  })
  @ApiNotFoundResponse({ description: 'Unknown drive.' })
  @ApiConflictResponse({ description: 'Closed drive, or outside its period.' })
  @ApiPayloadTooLargeResponse({ description: 'Proof larger than 2 MB.' })
  donate(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateDonationDto,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    return this.donations.donate(user.userId, id, dto, file);
  }

  @Get(':id/donations')
  @CheckPolicy('donation:verify')
  @ApiNotFoundResponse({ description: 'Unknown drive.' })
  donationsOf(@Param('id', ParseUUIDPipe) id: string, @Query() query: ListDonationsQueryDto) {
    return this.donations.listDonations(id, query);
  }

  /** The disbursement proof (image or PDF ≤ 10 MB) travels in the multipart field `file`. */
  @Post(':id/disbursements')
  @CheckPolicy('donation:manage')
  @UseInterceptors(SingleFileInterceptor)
  @ApiConsumes('multipart/form-data')
  @ApiBadRequestResponse({ description: 'No proof, or invalid fields.' })
  @ApiNotFoundResponse({ description: 'Unknown drive.' })
  @ApiConflictResponse({ description: 'More than the verified donations left.' })
  @ApiPayloadTooLargeResponse({ description: 'Proof larger than 10 MB.' })
  disburse(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateDisbursementDto,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    return this.donations.disburse(id, user.userId, dto, file);
  }

  @Get(':id/report')
  @CheckPolicy('donation:view')
  @ApiNotFoundResponse({ description: 'Unknown drive.' })
  report(@Param('id', ParseUUIDPipe) id: string, @Query() query: PaginationQueryDto) {
    return this.donations.report(id, query);
  }
}

/** US-22.3: SSD's decisions and the private transfer proof. */
@ApiTags('donation')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid access token.' })
@Controller()
export class DonationController {
  constructor(private readonly donations: DonationService) {}

  @Post('donations/:id/decision')
  @HttpCode(HttpStatus.OK)
  @CheckPolicy('donation:verify')
  @ApiBadRequestResponse({ description: 'A rejection without a reason of at least 10 characters.' })
  @ApiNotFoundResponse({ description: 'Unknown donation.' })
  @ApiConflictResponse({ description: 'Decided already.' })
  decide(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DonationDecisionDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.donations.decide(id, user.userId, dto);
  }

  @Get('donations/:id/proof')
  @CheckPolicy('donation:view')
  @ApiForbiddenResponse({ description: 'Neither SSD nor the donor.' })
  @ApiNotFoundResponse({ description: 'Unknown donation.' })
  async proof(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    const { stream, ...headers } = await this.donations.donationProof(id, user.userId);
    return new StreamableFile(stream, headers);
  }

  @Get('me/donations')
  @CheckPolicy('donation:view')
  mine(@Query() query: PaginationQueryDto, @CurrentUser() user: AuthUser) {
    return this.donations.myDonations(user.userId, query);
  }

  @Get('disbursements/:id/proof')
  @CheckPolicy('donation:view')
  @ApiNotFoundResponse({ description: 'Unknown disbursement.' })
  async disbursementProof(@Param('id', ParseUUIDPipe) id: string) {
    const { stream, ...headers } = await this.donations.disbursementProof(id);
    return new StreamableFile(stream, headers);
  }
}
