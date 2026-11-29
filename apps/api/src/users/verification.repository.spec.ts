import { Prisma } from '../generated/prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import { VerificationRepository } from './verification.repository';

/**
 * The races test/verification.e2e-spec.ts cannot trigger on demand: two requests hitting the partial unique
 * index at once, and two Admins deciding the same request at once.
 */
describe('VerificationRepository races', () => {
  const duplicate = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: 'test',
  });

  it('returns null when a concurrent request already holds the live slot', async () => {
    const prisma = { studentVerification: { create: jest.fn().mockRejectedValue(duplicate) } };
    const repo = new VerificationRepository(prisma as unknown as PrismaService);

    await expect(
      repo.create({ userId: 'u1', nrp: '5025241001', batchYear: 2024 }),
    ).resolves.toBeNull();
  });

  it('passes on other database errors from create', async () => {
    const failure = new Error('connection lost');
    const prisma = { studentVerification: { create: jest.fn().mockRejectedValue(failure) } };
    const repo = new VerificationRepository(prisma as unknown as PrismaService);

    await expect(repo.create({ userId: 'u1', nrp: '5025241001', batchYear: 2024 })).rejects.toBe(
      failure,
    );
  });

  it('returns false when another Admin moved the request first', async () => {
    // Arrange: the conditional update matches no row
    const tx = { studentVerification: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) } };
    const prisma = { $transaction: (fn: (t: typeof tx) => Promise<unknown>) => fn(tx) };
    const repo = new VerificationRepository(prisma as unknown as PrismaService);

    // Act
    const done = await repo.decide('v1', 'PENDING', {
      status: 'APPROVED',
      reason: null,
      decidedById: 'admin',
    });

    // Assert
    expect(done).toBe(false);
  });

  it('passes on other database errors from a decision', async () => {
    const failure = new Error('connection lost');
    const prisma = { $transaction: jest.fn().mockRejectedValue(failure) };
    const repo = new VerificationRepository(prisma as unknown as PrismaService);

    await expect(
      repo.decide('v1', 'PENDING', { status: 'REJECTED', reason: 'x', decidedById: 'admin' }),
    ).rejects.toBe(failure);
  });
});
