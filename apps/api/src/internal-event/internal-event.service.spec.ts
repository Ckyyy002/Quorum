import type { PolicyService } from '../policy/policy.service';
import type { UploadService } from '../upload/upload.service';
import type { InternalEventRepository } from './internal-event.repository';
import { InternalEventService } from './internal-event.service';

/** The failure the e2e tests cannot trigger on demand; the rest is covered end to end. */
describe('InternalEventService failures', () => {
  it('removes the stored poster when creating the event fails', async () => {
    // Arrange
    const uploads = {
      store: jest.fn().mockResolvedValue({ id: 'f1' }),
      remove: jest.fn().mockResolvedValue(undefined),
    };
    const repo = { create: jest.fn().mockRejectedValue(new Error('db down')) };
    const service = new InternalEventService(
      repo as unknown as InternalEventRepository,
      uploads as unknown as UploadService,
      {} as PolicyService,
    );
    const hours = (n: number) => new Date(Date.now() + n * 3_600_000).toISOString();

    // Act
    const result = service.create(
      'u1',
      {
        name: 'Makrab',
        description: 'Malam keakraban kabinet.',
        startsAt: hours(48),
        endsAt: hours(52),
        place: 'Aula',
        audience: 'FUNGSIONARIS',
        registrationDeadline: hours(24),
      },
      {} as Express.Multer.File,
    );

    // Assert
    await expect(result).rejects.toThrow('db down');
    expect(uploads.remove).toHaveBeenCalledWith('f1');
  });
});
