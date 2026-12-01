import type { EventEmitter2 } from '@nestjs/event-emitter';
import type { PolicyService } from '../policy/policy.service';
import type { UploadService } from '../upload/upload.service';
import type { DesignRepository } from './design.repository';
import { DesignService } from './design.service';

/** The failures the e2e tests cannot trigger on demand: a database error after a file was stored, and a race. */
describe('DesignService failures', () => {
  const build = (repo: Partial<Record<keyof DesignRepository, jest.Mock>>, isCmi = true) => {
    const uploads = {
      store: jest.fn().mockResolvedValue({ id: 'f1' }),
      remove: jest.fn().mockResolvedValue(undefined),
    };
    const events = { emit: jest.fn() };
    const policy = {
      // A CMI member, so `can(actor, 'design:process')` holds.
      actorFor: jest.fn().mockResolvedValue({
        userId: 'u1',
        isAdmin: false,
        membership: isCmi
          ? { roleGroup: 'STAFF', departmentCode: 'CMI', biroCode: 'CREATIVE_DESIGN' }
          : null,
      }),
    };
    const service = new DesignService(
      repo as unknown as DesignRepository,
      uploads as unknown as UploadService,
      policy as unknown as PolicyService,
      events as unknown as EventEmitter2,
    );
    return { service, uploads, events };
  };

  it('removes the stored brief when creating the request fails', async () => {
    // Arrange
    const { service, uploads } = build({
      create: jest.fn().mockRejectedValue(new Error('db down')),
    });
    const deadline = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);

    // Act
    const result = service.create(
      'p1',
      'u1',
      { kind: 'FEED', brief: 'Poster open recruitment.', size: '1080 PNG', deadline },
      {} as Express.Multer.File,
    );

    // Assert
    await expect(result).rejects.toThrow('db down');
    expect(uploads.remove).toHaveBeenCalledWith('f1');
  });

  it('answers 409 and emails nobody when the request moved meanwhile', async () => {
    // Arrange
    const { service, events } = build({
      findState: jest.fn().mockResolvedValue({
        status: 'ACCEPTED',
        revisions: 0,
        prokerId: 'p1',
        requesterId: 'someone-else',
        resultFileId: null,
        resultLink: null,
        proker: { name: 'Open Recruitment' },
        requester: { id: 'u2', name: 'Kadep', email: 'k@x.test' },
        designer: null,
      }),
      move: jest.fn().mockResolvedValue(false),
    });

    // Act
    const result = service.move('u1', 'r1', { status: 'IN_PROGRESS' });

    // Assert
    await expect(result).rejects.toThrow('changed meanwhile');
    expect(events.emit).not.toHaveBeenCalled();
  });
});
