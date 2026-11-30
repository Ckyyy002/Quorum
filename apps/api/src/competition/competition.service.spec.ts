import type { UploadService } from '../upload/upload.service';
import type { CompetitionRepository } from './competition.repository';
import { CompetitionService } from './competition.service';

/** The failure the e2e tests cannot trigger on demand; the rest is covered end to end. */
describe('CompetitionService failures', () => {
  it('removes the stored poster when the insert fails', async () => {
    // Arrange
    const uploads = {
      store: jest.fn().mockResolvedValue({ id: 'f1' }),
      remove: jest.fn().mockResolvedValue(undefined),
    };
    const repo = { create: jest.fn().mockRejectedValue(new Error('db down')) };
    const service = new CompetitionService(
      repo as unknown as CompetitionRepository,
      uploads as unknown as UploadService,
    );
    const tomorrow = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);

    // Act
    const result = service.create(
      'u1',
      {
        name: 'Gemastik',
        organizer: 'Puspresnas',
        category: 'CP',
        level: 'NASIONAL',
        registrationDeadline: tomorrow,
        fee: 0,
        link: 'https://example.com',
      },
      {} as Express.Multer.File,
    );

    // Assert
    await expect(result).rejects.toThrow('db down');
    expect(uploads.remove).toHaveBeenCalledWith('f1');
  });
});
