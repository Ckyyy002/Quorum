/**
 * US-19 EDD merch: catalogue availability, photo limit and the sales report. Plain TypeScript: no Nest or Prisma.
 * Money is integer rupiah throughout (architecture rule 9).
 */

/** The department whose functionaries run the merch (Department.code). */
export const EDD_DEPARTMENT_CODE = 'EDD';

export const PAYMENT_METHODS = ['TUNAI', 'TRANSFER'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export type Availability = 'TERSEDIA' | 'HAMPIR_HABIS' | 'HABIS';

/** US-19.3: below this many items a variant is "almost sold out". */
export const LOW_STOCK = 5;

/** What a Mahasiswa TC sees instead of the stock number. */
export function availability(stock: number): Availability {
  if (stock <= 0) return 'HABIS';
  return stock < LOW_STOCK ? 'HAMPIR_HABIS' : 'TERSEDIA';
}

/** US-19.1: at most 3 photos per product. */
export const MAX_PRODUCT_PHOTOS = 3;

export const photoProblem = (current: number): string | null =>
  current >= MAX_PRODUCT_PHOTOS ? `A product has at most ${MAX_PRODUCT_PHOTOS} photos` : null;

/** One live (not cancelled) sale as the report reads it; prices were copied at sale time. */
export interface SaleLine {
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  unitCost: number;
}

export interface ProductTotals {
  productId: string;
  productName: string;
  quantity: number;
  revenue: number;
  cost: number;
  profit: number;
}

/**
 * US-19.4: revenue, cost and profit per product and in total, computed on the server from the prices each
 * sale recorded, so a later price change does not rewrite history. Products sorted by name.
 */
export function salesReport(lines: readonly SaleLine[]) {
  const byProduct = new Map<string, ProductTotals>();
  for (const l of lines) {
    const row = byProduct.get(l.productId) ?? {
      productId: l.productId,
      productName: l.productName,
      quantity: 0,
      revenue: 0,
      cost: 0,
      profit: 0,
    };
    row.quantity += l.quantity;
    row.revenue += l.quantity * l.unitPrice;
    row.cost += l.quantity * l.unitCost;
    row.profit = row.revenue - row.cost;
    byProduct.set(l.productId, row);
  }
  const products = [...byProduct.values()].sort((a, b) =>
    a.productName.localeCompare(b.productName),
  );
  const sum = (key: 'quantity' | 'revenue' | 'cost' | 'profit') =>
    products.reduce((total, p) => total + p[key], 0);
  return {
    products,
    totals: {
      quantity: sum('quantity'),
      revenue: sum('revenue'),
      cost: sum('cost'),
      profit: sum('profit'),
    },
  };
}
