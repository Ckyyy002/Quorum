import type { PrismaService } from '../prisma/prisma.service';
import { MerchRepository } from './merch.repository';

/** Only a duplicate name becomes null (409); every other database error must reach the caller. */
describe('MerchRepository errors', () => {
  it('passes on other database errors from a product update', async () => {
    const failure = new Error('connection lost');
    const prisma = { product: { update: jest.fn().mockRejectedValue(failure) } };
    const repo = new MerchRepository(prisma as unknown as PrismaService);

    await expect(repo.updateProduct('p1', { price: 1 })).rejects.toBe(failure);
  });
});
