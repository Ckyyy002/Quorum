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
  CreateDepositDto,
  CreateProductDto,
  CreateSaleDto,
  DayRangeQueryDto,
  ListProductsQueryDto,
  ListSalesQueryDto,
  RestockDto,
  UpdateProductDto,
  VariantDto,
} from './dto/merch.dto';
import { MerchService } from './merch.service';

/** US-19.1–19.3: the catalogue, variants, photos and stock. */
@ApiTags('merch')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid access token.' })
@Controller()
export class ProductController {
  constructor(private readonly merch: MerchService) {}

  @Post('products')
  @CheckPolicy('merch:manage')
  @ApiBadRequestResponse({ description: 'Invalid fields or two variants with the same name.' })
  @ApiConflictResponse({ description: 'Another product has this name.' })
  create(@Body() dto: CreateProductDto, @CurrentUser() user: AuthUser) {
    return this.merch.createProduct(user.userId, dto);
  }

  /** Mahasiswa TC get availability only; EDD and Sekjen Keu also get stock and cost price. */
  @Get('products')
  @CheckPolicy('merch:view')
  list(@Query() query: ListProductsQueryDto, @CurrentUser() user: AuthUser) {
    return this.merch.listProducts(user.userId, query);
  }

  @Get('products/:id')
  @CheckPolicy('merch:view')
  @ApiNotFoundResponse({ description: 'Unknown product.' })
  detail(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.merch.product(user.userId, id);
  }

  @Patch('products/:id')
  @CheckPolicy('merch:manage')
  @ApiNotFoundResponse({ description: 'Unknown product.' })
  @ApiConflictResponse({ description: 'Another product has this name.' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProductDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.merch.updateProduct(id, user.userId, dto);
  }

  @Post('products/:id/archive')
  @HttpCode(HttpStatus.OK)
  @CheckPolicy('merch:manage')
  @ApiNotFoundResponse({ description: 'Unknown product.' })
  @ApiConflictResponse({ description: 'Archived already.' })
  archive(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.merch.archiveProduct(id, user.userId);
  }

  @Post('products/:id/variants')
  @CheckPolicy('merch:manage')
  @ApiNotFoundResponse({ description: 'Unknown product.' })
  @ApiConflictResponse({ description: 'Archived product, or the variant name exists.' })
  addVariant(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VariantDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.merch.addVariant(id, user.userId, dto);
  }

  @Post('products/:id/photos')
  @CheckPolicy('merch:manage')
  @UseInterceptors(ImageFileInterceptor)
  @ApiConsumes('multipart/form-data')
  @ApiBadRequestResponse({ description: 'No file, or not an image.' })
  @ApiConflictResponse({ description: 'The product has 3 photos already.' })
  @ApiPayloadTooLargeResponse({ description: 'Photo larger than 2 MB.' })
  addPhoto(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    return this.merch.addPhoto(id, user.userId, file);
  }

  @Delete('products/:id/photos/:photoId')
  @CheckPolicy('merch:manage')
  @ApiNotFoundResponse({ description: 'Unknown photo of this product.' })
  removePhoto(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('photoId', ParseUUIDPipe) photoId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.merch.removePhoto(id, photoId, user.userId);
  }

  @Get('products/:id/photos/:photoId')
  @CheckPolicy('merch:view')
  @ApiNotFoundResponse({ description: 'Unknown photo of this product.' })
  async photo(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('photoId', ParseUUIDPipe) photoId: string,
  ) {
    const { stream, ...headers } = await this.merch.photo(id, photoId);
    return new StreamableFile(stream, headers);
  }

  /** US-19.2: the append-only stock log of every variant of the product, newest first. */
  @Get('products/:id/movements')
  @CheckPolicy('merch:manage')
  @ApiNotFoundResponse({ description: 'Unknown product.' })
  movements(@Param('id', ParseUUIDPipe) id: string, @Query() query: PaginationQueryDto) {
    return this.merch.movements(id, query);
  }

  @Post('variants/:id/restock')
  @HttpCode(HttpStatus.OK)
  @CheckPolicy('merch:manage')
  @ApiNotFoundResponse({ description: 'Unknown variant.' })
  @ApiConflictResponse({ description: 'The product is archived.' })
  restock(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RestockDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.merch.restock(id, user.userId, dto);
  }
}

/** US-19.2, 19.4: sales, the sales report and profit deposits. */
@ApiTags('merch')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid access token.' })
@Controller()
export class SalesController {
  constructor(private readonly merch: MerchService) {}

  @Post('sales')
  @CheckPolicy('merch:manage')
  @ApiNotFoundResponse({ description: 'Unknown variant.' })
  @ApiConflictResponse({ description: 'Not enough stock, or the product is archived.' })
  create(@Body() dto: CreateSaleDto, @CurrentUser() user: AuthUser) {
    return this.merch.createSale(user.userId, dto);
  }

  @Get('sales')
  @CheckPolicy('merch:report')
  list(@Query() query: ListSalesQueryDto) {
    return this.merch.listSales(query);
  }

  @Post('sales/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @CheckPolicy('merch:manage')
  @ApiNotFoundResponse({ description: 'Unknown sale.' })
  @ApiConflictResponse({ description: 'Cancelled already.' })
  cancel(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.merch.cancelSale(id, user.userId);
  }

  /** US-19.4: per product and total, for WIB days `from`..`to`; cancelled sales are left out. */
  @Get('merch/report')
  @CheckPolicy('merch:report')
  report(@Query() query: DayRangeQueryDto) {
    return this.merch.report(query);
  }

  @Post('profit-deposits')
  @CheckPolicy('merch:deposit')
  @UseInterceptors(SingleFileInterceptor)
  @ApiConsumes('multipart/form-data')
  @ApiBadRequestResponse({ description: 'Invalid fields, or the proof is missing or not allowed.' })
  @ApiPayloadTooLargeResponse({ description: 'Proof larger than 10 MB.' })
  deposit(
    @Body() dto: CreateDepositDto,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    return this.merch.createDeposit(user.userId, dto, file);
  }

  @Get('profit-deposits')
  @CheckPolicy('merch:report')
  deposits(@Query() query: PaginationQueryDto) {
    return this.merch.listDeposits(query);
  }

  @Get('profit-deposits/:id/proof')
  @CheckPolicy('merch:report')
  @ApiNotFoundResponse({ description: 'Unknown deposit.' })
  async proof(@Param('id', ParseUUIDPipe) id: string) {
    const { stream, ...headers } = await this.merch.depositProof(id);
    return new StreamableFile(stream, headers);
  }
}
