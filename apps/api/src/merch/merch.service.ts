import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { paginated, skipTake, type PaginationQueryDto } from '../common/pagination';
import { wibDay } from '../common/wib';
import { can } from '../policy/domain/policy';
import { PolicyService } from '../policy/policy.service';
import { EVIDENCE_FILES, IMAGE_FILES } from '../upload/domain/upload-rules';
import { UploadService } from '../upload/upload.service';
import { availability, photoProblem, salesReport } from './domain/merch';
import type {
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
import { MerchRepository, type ProductRow } from './merch.repository';

const DAY_MS = 24 * 60 * 60 * 1000;
const NAME_TAKEN = 'Another product already has this name';
const VARIANT_TAKEN = 'This product already has a variant with this name';

/**
 * US-19.1, 19.3: Mahasiswa TC see the sell price and availability only; EDD and the Sekjen Keuangan also see
 * the cost price and the stock numbers.
 */
function view(p: ProductRow, internal: boolean) {
  const variants = p.variants.map((v) => ({
    id: v.id,
    name: v.name,
    availability: availability(v.stock),
    ...(internal && { stock: v.stock }),
  }));
  const { costPrice, ...shared } = p;
  return { ...shared, ...(internal && { costPrice }), variants };
}

/** WIB days `from`..`to`, both inclusive, as an instant range. */
function dayRange(q: { from?: string; to?: string }) {
  if (!q.from && !q.to) return undefined;
  return {
    gte: q.from ? wibDay(q.from) : undefined,
    lt: q.to ? new Date(wibDay(q.to).getTime() + DAY_MS) : undefined,
  };
}

/** US-19: EDD runs the merch; Mahasiswa TC browse it; the Sekjen Keuangan reads the money side. */
@Injectable()
export class MerchService {
  constructor(
    private readonly merch: MerchRepository,
    private readonly uploads: UploadService,
    private readonly policy: PolicyService,
  ) {}

  async createProduct(userId: string, dto: CreateProductDto) {
    const { variants, ...data } = dto;
    if (new Set(variants.map((v) => v.name.toLowerCase())).size !== variants.length) {
      throw new BadRequestException('Variant names must differ');
    }
    const created = await this.merch.createProduct(data, variants, userId);
    if (!created) throw new ConflictException(NAME_TAKEN);
    return view(created, true);
  }

  async updateProduct(id: string, userId: string, dto: UpdateProductDto) {
    await this.productState(id);
    const updated = await this.merch.updateProduct(id, { ...dto, updatedById: userId });
    if (!updated) throw new ConflictException(NAME_TAKEN);
    return view(updated, true);
  }

  async archiveProduct(id: string, userId: string) {
    await this.productState(id);
    if (!(await this.merch.archiveProduct(id, userId))) {
      throw new ConflictException('The product is archived already');
    }
    return this.product(userId, id);
  }

  async listProducts(userId: string, query: ListProductsQueryDto) {
    const internal = await this.seesInternals(userId);
    const { data, total } = await this.merch.listProducts(
      { archived: query.archived ?? false, q: query.q },
      skipTake(query),
    );
    return paginated(
      data.map((p) => view(p, internal)),
      total,
      query,
    );
  }

  async product(userId: string, id: string) {
    const found = await this.merch.findProduct(id);
    if (!found) throw new NotFoundException('Product not found');
    return view(found, await this.seesInternals(userId));
  }

  /** 409 for an archived product or a duplicate variant name. */
  async addVariant(productId: string, userId: string, dto: VariantDto) {
    const state = await this.productState(productId);
    if (state.archivedAt) throw new ConflictException('An archived product gets no new variants');
    if (!(await this.merch.addVariant(productId, dto, userId))) {
      throw new ConflictException(VARIANT_TAKEN);
    }
    return this.product(userId, productId);
  }

  /** US-19.1: 409 past 3 photos. */
  async addPhoto(productId: string, userId: string, file: Express.Multer.File | undefined) {
    if (!file) throw new BadRequestException('Choose an image file');
    const problem = photoProblem((await this.productState(productId))._count.photos);
    if (problem) throw new ConflictException(problem);
    const stored = await this.uploads.store(file, userId, {
      kind: 'PRODUCT_PHOTO',
      accept: IMAGE_FILES,
    });
    await this.merch.addPhoto(productId, stored.id);
    return this.product(userId, productId);
  }

  async removePhoto(productId: string, photoId: string, userId: string) {
    const photo = await this.merch.findPhoto(productId, photoId);
    if (!photo) throw new NotFoundException('Photo not found');
    await this.merch.deletePhoto(photo.id);
    await this.uploads.remove(photo.fileId);
    return this.product(userId, productId);
  }

  async photo(productId: string, photoId: string) {
    return this.uploads.open((await this.merch.findPhoto(productId, photoId))?.fileId);
  }

  /** US-19.2: 404 unknown variant, 409 archived product. */
  async restock(variantId: string, userId: string, dto: RestockDto) {
    const variant = await this.merch.findVariant(variantId);
    if (!variant) throw new NotFoundException('Variant not found');
    if (variant.product.archivedAt) throw new ConflictException('The product is archived');
    return this.merch.restock(variantId, dto.quantity, dto.note, userId);
  }

  async movements(productId: string, query: PaginationQueryDto) {
    await this.productState(productId);
    const { data, total } = await this.merch.movements(productId, skipTake(query));
    return paginated(data, total, query);
  }

  /**
   * US-19.2: 404 unknown variant; 409 archived product or not enough stock. The price and cost are copied
   * onto the sale so the report stays right after a price change.
   */
  async createSale(userId: string, dto: CreateSaleDto) {
    const variant = await this.merch.findVariant(dto.variantId);
    if (!variant) throw new NotFoundException('Variant not found');
    if (variant.product.archivedAt) throw new ConflictException('The product is archived');
    const sale = await this.merch.createSale({
      variantId: dto.variantId,
      quantity: dto.quantity,
      unitPrice: dto.unitPrice ?? variant.product.price,
      unitCost: variant.product.costPrice,
      method: dto.method,
      buyerName: dto.buyerName || null,
      soldAt: dto.soldAt ? new Date(dto.soldAt) : new Date(),
      createdById: userId,
    });
    if (!sale) throw new ConflictException('Not enough stock for this sale');
    return this.merch.findSale(sale.id);
  }

  /** US-19.2: 404 unknown, 409 cancelled already. */
  async cancelSale(id: string, userId: string) {
    if (!(await this.merch.findSale(id))) throw new NotFoundException('Sale not found');
    if (!(await this.merch.cancelSale(id, userId))) {
      throw new ConflictException('The sale is cancelled already');
    }
    return this.merch.findSale(id);
  }

  async listSales(query: ListSalesQueryDto) {
    const { data, total } = await this.merch.listSales(
      { soldAt: dayRange(query), productId: query.productId },
      skipTake(query),
    );
    return paginated(data, total, query);
  }

  /** US-19.4: revenue, cost and profit per product for the WIB day range, plus what was deposited. */
  async report(query: DayRangeQueryDto) {
    const range = dayRange(query);
    const [lines, deposited] = await Promise.all([
      this.merch.reportLines(range),
      this.merch.depositedTotal(range),
    ]);
    return { ...salesReport(lines), deposited };
  }

  /** US-19.4: the proof (photo or PDF of the transfer) is required. */
  async createDeposit(
    userId: string,
    dto: CreateDepositDto,
    file: Express.Multer.File | undefined,
  ) {
    if (!file) throw new BadRequestException('Attach the proof of the deposit');
    const stored = await this.uploads.store(file, userId, {
      kind: 'DEPOSIT_PROOF',
      accept: EVIDENCE_FILES,
    });
    try {
      return await this.merch.createDeposit({
        depositedOn: wibDay(dto.depositedOn),
        amount: dto.amount,
        note: dto.note || null,
        proofFileId: stored.id,
        createdById: userId,
      });
    } catch (e) {
      await this.uploads.remove(stored.id);
      throw e;
    }
  }

  async listDeposits(query: PaginationQueryDto) {
    const { data, total } = await this.merch.listDeposits(skipTake(query));
    return paginated(data, total, query);
  }

  async depositProof(id: string) {
    return this.uploads.open((await this.merch.findDepositProof(id))?.proofFileId);
  }

  private async productState(id: string) {
    const state = await this.merch.findProductState(id);
    if (!state) throw new NotFoundException('Product not found');
    return state;
  }

  private async seesInternals(userId: string): Promise<boolean> {
    return can(await this.policy.actorFor(userId), 'merch:report');
  }
}
