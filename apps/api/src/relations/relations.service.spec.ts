import type { EventEmitter2 } from '@nestjs/event-emitter';
import type { UploadService } from '../upload/upload.service';
import type { RelationsRepository } from './relations.repository';
import { RelationsService } from './relations.service';

/** The races the e2e tests cannot trigger on demand: another EA member moved the status first. */
describe('RelationsService lost races', () => {
  const build = (repo: Partial<Record<keyof RelationsRepository, jest.Mock>>) => {
    const events = { emit: jest.fn() };
    const service = new RelationsService(
      repo as unknown as RelationsRepository,
      {} as UploadService,
      events as unknown as EventEmitter2,
    );
    return { service, events };
  };

  it('answers 409 when the collaboration status changed between the read and the write', async () => {
    // Arrange
    const { service } = build({
      findCollaborationState: jest.fn().mockResolvedValue({ status: 'PENJAJAKAN' }),
      moveCollaboration: jest.fn().mockResolvedValue(false),
    });

    // Act
    const result = service.moveCollaboration('c1', 'u1', { status: 'NEGOSIASI' });

    // Assert
    await expect(result).rejects.toThrow('changed meanwhile');
  });

  it('answers 409 and emails nobody when the request status changed meanwhile', async () => {
    // Arrange
    const { service, events } = build({
      findRequestState: jest.fn().mockResolvedValue({
        status: 'DITERIMA',
        proker: { id: 'p1', name: 'Data Talk' },
        requester: { id: 'u2', name: 'Sekdep', email: 's@x.test' },
      }),
      moveRequest: jest.fn().mockResolvedValue(null),
    });

    // Act
    const result = service.moveRequest('r1', 'u1', { status: 'DIPROSES' });

    // Assert
    await expect(result).rejects.toThrow('changed meanwhile');
    expect(events.emit).not.toHaveBeenCalled();
  });
});
