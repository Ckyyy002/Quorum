import type { PrismaService } from '../prisma/prisma.service';
import { CommunityRepository } from './community.repository';

/** Only a duplicate name becomes null (409); every other database error must reach the caller. */
describe('CommunityRepository errors', () => {
  const data = {
    name: 'TC Futsal',
    kind: 'OLAHRAGA' as const,
    description: 'Futsal tiap Jumat.',
    contactPerson: 'Budi',
    createdById: 'u1',
    updatedById: 'u1',
  };

  it('passes on other database errors from create and update', async () => {
    const failure = new Error('connection lost');
    const prisma = {
      community: {
        create: jest.fn().mockRejectedValue(failure),
        update: jest.fn().mockRejectedValue(failure),
      },
    };
    const repo = new CommunityRepository(prisma as unknown as PrismaService);

    await expect(repo.createCommunity(data)).rejects.toBe(failure);
    await expect(repo.updateCommunity('c1', { name: 'Baru' })).rejects.toBe(failure);
  });
});
