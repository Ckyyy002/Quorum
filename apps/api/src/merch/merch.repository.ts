import { Injectable } from '@nestjs/common';
import { isUniqueViolation } from '../common/prisma-errors';
import type { PaymentMethod, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { EVIDENCE_FILE_SELECT } from '../upload/upload.repository';
import type { SaleLine } from './domain/merch';

const PRODUCT_SELECT = {
  id: true,
  name: true,
  description: true,
  price: true,
  costPrice: true,
  archivedAt: true,
  createdAt: true,
  updatedAt: true,
  variants: { select: { id: true, name: true, stock: true }, orderBy: { name: 'asc' } },
  photos: { select: { id: true }, orderBy: { createdAt: 'asc' } },
} satisfies Prisma.ProductSelect;

export type ProductRow = Prisma.ProductGetPayload<{ select: typeof PRODUCT_SELECT }>;

const PERSON = { select: { id: true, name: true } } as const;

/** Null from a product or variant write means the name is taken (409). */
async function unlessDuplicate<T>(write: Promise<T>): Promise<T | null> {
  try {
    return await write;
  } catch (e) {
    if (isUniqueViolation(e)) return null;
    throw e;
  }
}

/**
 * US-19 merch. Every stock change writes the variant's balance and its StockMovement row in one transaction,
 * so `stock` always equals the sum of the log.
 */
@Injectable()
export class MerchRepository {
  constructor(private readonly prisma: PrismaService) {}

  createProduct(
    data: { name: string; description: string; price: number; costPrice: number },
    variants: { name: string; stock: number }[],
    userId: string,
  ) {
    return unlessDuplicate(
      this.prisma.$transaction(async (tx) => {
        const product = await tx.product.create({
          data: {
            ...data,
            createdById: userId,
            updatedById: userId,
            variants: { create: variants },
          },
          select: { id: true, variants: { select: { id: true, stock: true } } },
        });
        await tx.stockMovement.createMany({
          data: product.variants
            .filter((v) => v.stock > 0)
            .map((v) => ({
              variantId: v.id,
              delta: v.stock,
              reason: 'INITIAL' as const,
              createdById: userId,
            })),
        });
        return tx.product.findUniqueOrThrow({ where: { id: product.id }, select: PRODUCT_SELECT });
      }),
    );
  }

  updateProduct(id: string, data: Prisma.ProductUncheckedUpdateInput) {
    return unlessDuplicate(
      this.prisma.product.update({ where: { id }, data, select: PRODUCT_SELECT }),
    );
  }

  findProduct(id: string) {
    return this.prisma.product.findUnique({ where: { id }, select: PRODUCT_SELECT });
  }

  findProductState(id: string) {
    return this.prisma.product.findUnique({
      where: { id },
      select: { archivedAt: true, _count: { select: { photos: true } } },
    });
  }

  async listProducts(
    filter: { archived: boolean; q?: string },
    page: { skip: number; take: number },
  ) {
    const where: Prisma.ProductWhereInput = {
      archivedAt: filter.archived ? { not: null } : null,
      ...(filter.q && { name: { contains: filter.q, mode: 'insensitive' } }),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.product.findMany({
        where,
        select: PRODUCT_SELECT,
        orderBy: { name: 'asc' },
        ...page,
      }),
      this.prisma.product.count({ where }),
    ]);
    return { data, total };
  }

  async archiveProduct(id: string, userId: string): Promise<boolean> {
    const { count } = await this.prisma.product.updateMany({
      where: { id, archivedAt: null },
      data: { archivedAt: new Date(), updatedById: userId },
    });
    return count > 0;
  }

  addVariant(productId: string, variant: { name: string; stock: number }, userId: string) {
    return unlessDuplicate(
      this.prisma.$transaction(async (tx) => {
        const created = await tx.productVariant.create({ data: { productId, ...variant } });
        if (variant.stock > 0) {
          await tx.stockMovement.create({
            data: {
              variantId: created.id,
              delta: variant.stock,
              reason: 'INITIAL',
              createdById: userId,
            },
          });
        }
        return created;
      }),
    );
  }

  /** The variant with what a sale or restock needs from its product. */
  findVariant(id: string) {
    return this.prisma.productVariant.findUnique({
      where: { id },
      select: {
        id: true,
        stock: true,
        product: { select: { id: true, price: true, costPrice: true, archivedAt: true } },
      },
    });
  }

  restock(variantId: string, quantity: number, note: string, userId: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.stockMovement.create({
        data: { variantId, delta: quantity, reason: 'RESTOCK', note, createdById: userId },
      });
      return tx.productVariant.update({
        where: { id: variantId },
        data: { stock: { increment: quantity } },
        select: { id: true, name: true, stock: true },
      });
    });
  }

  async movements(productId: string, page: { skip: number; take: number }) {
    const where = { variant: { productId } };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.stockMovement.findMany({
        where,
        select: {
          id: true,
          delta: true,
          reason: true,
          note: true,
          saleId: true,
          createdAt: true,
          variant: { select: { id: true, name: true } },
          createdBy: PERSON,
        },
        orderBy: { createdAt: 'desc' },
        ...page,
      }),
      this.prisma.stockMovement.count({ where }),
    ]);
    return { data, total };
  }

  addPhoto(productId: string, fileId: string) {
    return this.prisma.productPhoto.create({ data: { productId, fileId }, select: { id: true } });
  }

  findPhoto(productId: string, photoId: string) {
    return this.prisma.productPhoto.findFirst({
      where: { id: photoId, productId },
      select: { id: true, fileId: true },
    });
  }

  async deletePhoto(id: string): Promise<void> {
    await this.prisma.productPhoto.delete({ where: { id } });
  }

  /**
   * US-19.2: decrements the stock only if enough is left (`stock >= quantity` in the WHERE), so two sales at
   * once can never oversell; then records the sale and its movement. Null when the stock was too low.
   */
  createSale(data: {
    variantId: string;
    quantity: number;
    unitPrice: number;
    unitCost: number;
    method: PaymentMethod;
    buyerName: string | null;
    soldAt: Date;
    createdById: string;
  }) {
    return this.prisma.$transaction(async (tx) => {
      const taken = await tx.productVariant.updateMany({
        where: { id: data.variantId, stock: { gte: data.quantity } },
        data: { stock: { decrement: data.quantity } },
      });
      if (taken.count === 0) return null;
      const sale = await tx.sale.create({ data, select: { id: true } });
      await tx.stockMovement.create({
        data: {
          variantId: data.variantId,
          delta: -data.quantity,
          reason: 'SALE',
          saleId: sale.id,
          createdById: data.createdById,
        },
      });
      return sale;
    });
  }

  /** US-19.2: marks the sale cancelled and gives its items back, once. False when it was cancelled already. */
  cancelSale(id: string, userId: string): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const marked = await tx.sale.updateMany({
        where: { id, cancelledAt: null },
        data: { cancelledAt: new Date(), cancelledById: userId },
      });
      if (marked.count === 0) return false;
      const sale = await tx.sale.findUniqueOrThrow({ where: { id } });
      await tx.productVariant.update({
        where: { id: sale.variantId },
        data: { stock: { increment: sale.quantity } },
      });
      await tx.stockMovement.create({
        data: {
          variantId: sale.variantId,
          delta: sale.quantity,
          reason: 'SALE_CANCELLED',
          saleId: id,
          createdById: userId,
        },
      });
      return true;
    });
  }

  findSale(id: string) {
    return this.prisma.sale.findUnique({ where: { id }, select: SALE_SELECT });
  }

  async listSales(
    filter: { soldAt?: { gte?: Date; lt?: Date }; productId?: string },
    page: { skip: number; take: number },
  ) {
    const where: Prisma.SaleWhereInput = {
      soldAt: filter.soldAt,
      ...(filter.productId && { variant: { productId: filter.productId } }),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.sale.findMany({
        where,
        select: SALE_SELECT,
        orderBy: { soldAt: 'desc' },
        ...page,
      }),
      this.prisma.sale.count({ where }),
    ]);
    return { data, total };
  }

  /** US-19.4: the live (not cancelled) sales in the range, flattened for `salesReport`. */
  async reportLines(soldAt: { gte?: Date; lt?: Date } | undefined): Promise<SaleLine[]> {
    const rows = await this.prisma.sale.findMany({
      where: { soldAt, cancelledAt: null },
      select: {
        quantity: true,
        unitPrice: true,
        unitCost: true,
        variant: { select: { product: { select: { id: true, name: true } } } },
      },
    });
    return rows.map((r) => ({
      productId: r.variant.product.id,
      productName: r.variant.product.name,
      quantity: r.quantity,
      unitPrice: r.unitPrice,
      unitCost: r.unitCost,
    }));
  }

  /** US-19.4: rupiah deposited to the treasury in the range (deposit day), 0 when none. */
  async depositedTotal(depositedOn: { gte?: Date; lt?: Date } | undefined): Promise<number> {
    const { _sum } = await this.prisma.profitDeposit.aggregate({
      where: { depositedOn },
      _sum: { amount: true },
    });
    return _sum.amount ?? 0;
  }

  createDeposit(data: Prisma.ProfitDepositUncheckedCreateInput) {
    return this.prisma.profitDeposit.create({ data, select: DEPOSIT_SELECT });
  }

  async listDeposits(page: { skip: number; take: number }) {
    const [data, total] = await this.prisma.$transaction([
      this.prisma.profitDeposit.findMany({
        select: DEPOSIT_SELECT,
        orderBy: { depositedOn: 'desc' },
        ...page,
      }),
      this.prisma.profitDeposit.count(),
    ]);
    return { data, total };
  }

  findDepositProof(id: string) {
    return this.prisma.profitDeposit.findUnique({ where: { id }, select: { proofFileId: true } });
  }
}

const SALE_SELECT = {
  id: true,
  quantity: true,
  unitPrice: true,
  unitCost: true,
  method: true,
  buyerName: true,
  soldAt: true,
  cancelledAt: true,
  variant: { select: { id: true, name: true, product: { select: { id: true, name: true } } } },
  createdBy: PERSON,
  cancelledBy: PERSON,
} satisfies Prisma.SaleSelect;

const DEPOSIT_SELECT = {
  id: true,
  depositedOn: true,
  amount: true,
  note: true,
  createdAt: true,
  proof: { select: EVIDENCE_FILE_SELECT },
  createdBy: PERSON,
} satisfies Prisma.ProfitDepositSelect;
