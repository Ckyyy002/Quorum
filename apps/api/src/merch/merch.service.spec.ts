import type { PolicyService } from '../policy/policy.service';
import type { UploadService } from '../upload/upload.service';
import type { MerchRepository } from './merch.repository';
import { MerchService } from './merch.service';

/** The failure the e2e tests cannot trigger on demand; the rest is covered end to end. */
describe('MerchService failures', () => {
  it('removes the stored proof when recording the deposit fails', async () => {
    // Arrange
    const uploads = {
      store: jest.fn().mockResolvedValue({ id: 'f1' }),
      remove: jest.fn().mockResolvedValue(undefined),
    };
    const repo = { createDeposit: jest.fn().mockRejectedValue(new Error('db down')) };
    const service = new MerchService(
      repo as unknown as MerchRepository,
      uploads as unknown as UploadService,
      {} as PolicyService,
    );

    // Act
    const result = service.createDeposit(
      'u1',
      { depositedOn: '2026-12-15', amount: 1000 },
      {} as Express.Multer.File,
    );

    // Assert
    await expect(result).rejects.toThrow('db down');
    expect(uploads.remove).toHaveBeenCalledWith('f1');
  });
});
