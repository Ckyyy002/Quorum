import type { UploadService } from '../upload/upload.service';
import type { CommunityRepository } from './community.repository';
import { CommunityService } from './community.service';

/** The failures the e2e tests cannot trigger on demand; the rest is covered end to end. */
describe('CommunityService failures', () => {
  const uploads = () => ({
    store: jest.fn().mockResolvedValue({ id: 'f1' }),
    remove: jest.fn().mockResolvedValue(undefined),
  });
  const image = {} as Express.Multer.File;
  const hours = (n: number) => new Date(Date.now() + n * 3_600_000).toISOString();

  it('removes the stored logo when creating the community fails', async () => {
    // Arrange
    const files = uploads();
    const repo = { createCommunity: jest.fn().mockRejectedValue(new Error('db down')) };
    const service = new CommunityService(
      repo as unknown as CommunityRepository,
      files as unknown as UploadService,
    );

    // Act
    const result = service.createCommunity(
      'u1',
      {
        name: 'TC Futsal',
        kind: 'OLAHRAGA',
        description: 'Futsal tiap Jumat.',
        contactPerson: 'Budi',
      },
      image,
    );

    // Assert
    await expect(result).rejects.toThrow('db down');
    expect(files.remove).toHaveBeenCalledWith('f1');
  });

  it('removes the stored poster when creating the event fails', async () => {
    const files = uploads();
    const repo = {
      findCommunityState: jest.fn().mockResolvedValue({ archivedAt: null, logoFileId: null }),
      createEvent: jest.fn().mockRejectedValue(new Error('db down')),
    };
    const service = new CommunityService(
      repo as unknown as CommunityRepository,
      files as unknown as UploadService,
    );

    const result = service.createEvent(
      'u1',
      {
        communityId: 'c1',
        title: 'Sparing',
        description: 'Sparing persahabatan.',
        startsAt: hours(24),
        endsAt: hours(26),
        place: 'GOR',
      },
      image,
    );

    await expect(result).rejects.toThrow('db down');
    expect(files.remove).toHaveBeenCalledWith('f1');
  });
});
