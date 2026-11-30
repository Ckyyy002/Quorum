import { availability, photoProblem, salesReport } from './merch';

describe('availability', () => {
  it.each([
    [0, 'HABIS'],
    [1, 'HAMPIR_HABIS'],
    [4, 'HAMPIR_HABIS'],
    [5, 'TERSEDIA'],
    [40, 'TERSEDIA'],
  ] as const)('stock %i is %s', (stock, expected) => {
    expect(availability(stock)).toBe(expected);
  });
});

describe('photoProblem', () => {
  it('allows a third photo but not a fourth', () => {
    expect(photoProblem(2)).toBeNull();
    expect(photoProblem(3)).toMatch(/at most 3/);
  });
});

describe('salesReport', () => {
  it('sums revenue, cost and profit per product from the recorded prices', () => {
    // Arrange: two sales of the hoodie at different prices, one of the sticker
    const lines = [
      { productId: 'h', productName: 'Hoodie', quantity: 2, unitPrice: 150_000, unitCost: 90_000 },
      { productId: 's', productName: 'Stiker', quantity: 10, unitPrice: 5_000, unitCost: 1_500 },
      { productId: 'h', productName: 'Hoodie', quantity: 1, unitPrice: 140_000, unitCost: 90_000 },
    ];

    // Act
    const report = salesReport(lines);

    // Assert
    expect(report.products).toEqual([
      {
        productId: 'h',
        productName: 'Hoodie',
        quantity: 3,
        revenue: 440_000,
        cost: 270_000,
        profit: 170_000,
      },
      {
        productId: 's',
        productName: 'Stiker',
        quantity: 10,
        revenue: 50_000,
        cost: 15_000,
        profit: 35_000,
      },
    ]);
    expect(report.totals).toEqual({
      quantity: 13,
      revenue: 490_000,
      cost: 285_000,
      profit: 205_000,
    });
  });

  it('reports zeros for a period without sales', () => {
    expect(salesReport([])).toEqual({
      products: [],
      totals: { quantity: 0, revenue: 0, cost: 0, profit: 0 },
    });
  });
});
