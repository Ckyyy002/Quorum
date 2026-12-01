import type { PrismaService } from '../prisma/prisma.service';
import { RelationsRepository } from './relations.repository';

/** Only a duplicate partner name becomes null (409); every other database error must reach the caller. */
describe('RelationsRepository errors', () => {
  it('passes on other database errors from partner create and update', async () => {
    const failure = new Error('connection lost');
    const prisma = {
      partner: {
        create: jest.fn().mockRejectedValue(failure),
        update: jest.fn().mockRejectedValue(failure),
      },
    };
    const repo = new RelationsRepository(prisma as unknown as PrismaService);

    await expect(
      repo.createPartner({
        name: 'PT Telkom',
        kind: 'PERUSAHAAN',
        contactPerson: 'Rina',
        createdById: 'u1',
        updatedById: 'u1',
      }),
    ).rejects.toBe(failure);
    await expect(repo.updatePartner('p1', { notes: 'x' })).rejects.toBe(failure);
  });
});
