import type { PrismaService } from '../prisma/prisma.service';
import { ProgramRepository } from './program.repository';

/** Only a duplicate check-in becomes false (409); every other database error must reach the caller. */
describe('ProgramRepository errors', () => {
  it('passes on other database errors from a check-in', async () => {
    const failure = new Error('connection lost');
    const prisma = { sessionAttendance: { create: jest.fn().mockRejectedValue(failure) } };
    const repo = new ProgramRepository(prisma as unknown as PrismaService);

    await expect(repo.markAttended('s1', 'r1')).rejects.toBe(failure);
  });
});
