import { ConflictException } from '@nestjs/common';
import type { EventEmitter2 } from '@nestjs/event-emitter';
import type { VerificationRepository } from './verification.repository';
import { VerificationService } from './verification.service';

/** The races the e2e tests cannot trigger on demand; the rest is covered end to end. */
describe('VerificationService races', () => {
  const pending = {
    id: 'v1',
    status: 'PENDING' as const,
    user: { id: 'u1', name: 'A', email: 'a@x.test', nrp: null },
  };

  it('answers 409 when a concurrent request won the unique index', async () => {
    // Arrange: every check passes, but the insert loses the race
    const repo = {
      hasActiveMembership: jest.fn().mockResolvedValue(false),
      latestFor: jest.fn().mockResolvedValue(null),
      nrpTaken: jest.fn().mockResolvedValue(false),
      create: jest.fn().mockResolvedValue(null),
    };
    const service = new VerificationService(
      repo as unknown as VerificationRepository,
      { emit: jest.fn() } as unknown as EventEmitter2,
    );

    // Act
    const result = service.request('u1', { nrp: '5025241001', batchYear: 2024 });

    // Assert
    await expect(result).rejects.toBeInstanceOf(ConflictException);
  });

  it('answers 409 and sends no email when another Admin decided first', async () => {
    const repo = {
      findById: jest.fn().mockResolvedValue(pending),
      decide: jest.fn().mockResolvedValue(false),
    };
    const events = { emit: jest.fn() };
    const service = new VerificationService(
      repo as unknown as VerificationRepository,
      events as unknown as EventEmitter2,
    );

    await expect(service.decide('v1', 'approve', 'admin', null)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(events.emit).not.toHaveBeenCalled();
  });
});
