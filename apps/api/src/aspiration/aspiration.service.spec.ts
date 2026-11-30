import { ConflictException, NotFoundException } from '@nestjs/common';
import type { EventEmitter2 } from '@nestjs/event-emitter';
import type { PolicyService } from '../policy/policy.service';
import type { UploadService } from '../upload/upload.service';
import { AspirationLimitStore } from './aspiration-limit.store';
import type { AspirationRepository } from './aspiration.repository';
import { AspirationService } from './aspiration.service';

/** The failures and races the e2e tests cannot trigger on demand; the rest is covered end to end. */
describe('AspirationService failures and races', () => {
  const build = (repo: object, uploads: object = {}, events = { emit: jest.fn() }) =>
    new AspirationService(
      repo as AspirationRepository,
      uploads as UploadService,
      {} as PolicyService,
      new AspirationLimitStore(),
      events as unknown as EventEmitter2,
    );
  const dto = {
    category: 'FASILITAS' as const,
    title: 'AC mati',
    body: 'AC ruang kelas mati dua minggu.',
    anonymous: false,
  };

  it('removes the stored file and counts nothing when the insert fails', async () => {
    // Arrange
    const uploads = {
      store: jest.fn().mockResolvedValue({ id: 'f1' }),
      remove: jest.fn().mockResolvedValue(undefined),
    };
    const repo = { create: jest.fn().mockRejectedValue(new Error('db down')) };
    const service = build(repo, uploads);

    // Act
    const result = service.submit('u1', dto, {} as Express.Multer.File);

    // Assert
    await expect(result).rejects.toThrow('db down');
    expect(uploads.remove).toHaveBeenCalledWith('f1');
  });

  it('answers 409 and sends no email when another SW member moved it first', async () => {
    const repo = {
      findState: jest.fn().mockResolvedValue({
        status: 'RECEIVED',
        title: 'AC mati',
        author: { id: 'u1', name: 'A', email: 'a@x.test' },
      }),
      respond: jest.fn().mockResolvedValue(false),
    };
    const events = { emit: jest.fn() };
    const service = build(repo, {}, events);

    await expect(
      service.respond('a1', { status: 'IN_PROGRESS', body: 'Sedang kami proses.' }, 'sw'),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(events.emit).not.toHaveBeenCalled();
  });

  it('answers 404 when hiding an aspiration that does not exist', async () => {
    const service = build({ findState: jest.fn().mockResolvedValue(null) });

    await expect(service.hide('a1', 'Konten tidak pantas')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
