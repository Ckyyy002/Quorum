import type { EventEmitter2 } from '@nestjs/event-emitter';
import type { PolicyService } from '../policy/policy.service';
import type { UploadService } from '../upload/upload.service';
import type { DesignService } from './design.service';
import type { PublicationRepository } from './publication.repository';
import { PublicationService } from './publication.service';

/** The failures the e2e tests cannot trigger on demand: database errors and a lost race. */
describe('PublicationService failures', () => {
  const build = (repo: Partial<Record<keyof PublicationRepository, jest.Mock>>) => {
    const uploads = {
      store: jest.fn().mockResolvedValue({ id: 'f1' }),
      remove: jest.fn().mockResolvedValue(undefined),
    };
    const events = { emit: jest.fn() };
    const service = new PublicationService(
      repo as unknown as PublicationRepository,
      {} as DesignService,
      uploads as unknown as UploadService,
      {} as PolicyService,
      events as unknown as EventEmitter2,
    );
    return { service, uploads, events };
  };

  it('passes on a database error that is not a duplicate platform', async () => {
    // Arrange
    const { service } = build({
      findDesign: jest
        .fn()
        .mockResolvedValue({ status: 'DONE', requesterId: 'u1', prokerId: 'p1' }),
      create: jest.fn().mockRejectedValue(new Error('db down')),
    });
    const dto = {
      platform: 'X' as const,
      caption: 'Open recruitment!',
      scheduledAt: new Date(Date.now() + 3_600_000).toISOString(),
    };

    // Act + Assert
    await expect(service.create('u1', 'd1', dto)).rejects.toThrow('db down');
  });

  it('removes the stored photo when saving the documentation fails', async () => {
    // Arrange
    const { service, uploads } = build({
      createDocumentation: jest.fn().mockRejectedValue(new Error('db down')),
    });

    // Act
    const result = service.document('u1', 'p1', { title: 'Pembukaan' }, {} as Express.Multer.File);

    // Assert
    await expect(result).rejects.toThrow('db down');
    expect(uploads.remove).toHaveBeenCalledWith('f1');
  });

  it('answers 409 and emails nobody when the post changed meanwhile', async () => {
    // Arrange
    const { service, events } = build({
      findState: jest.fn().mockResolvedValue({ status: 'SCHEDULED' }),
      change: jest.fn().mockResolvedValue(false),
    });

    // Act
    const result = service.post('pub1', 'https://x.com/a');

    // Assert
    await expect(result).rejects.toThrow('changed meanwhile');
    expect(events.emit).not.toHaveBeenCalled();
  });
});
