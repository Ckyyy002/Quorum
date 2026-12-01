import { Logger } from '@nestjs/common';
import { AuditRecorded } from '../common/audit.events';
import type { AuditRepository } from './audit.repository';
import { AuditService } from './audit.service';

describe('AuditService.record', () => {
  const build = (create: jest.Mock) => new AuditService({ create } as unknown as AuditRepository);

  it('writes nothing for an update that changed nothing', async () => {
    const create = jest.fn();

    await build(create).record(
      new AuditRecorded('u1', 'TASK', 't1', 'UPDATE', { title: 'A' }, { title: 'A' }),
    );

    expect(create).not.toHaveBeenCalled();
  });

  it('logs a failed write instead of failing the request that caused it', async () => {
    // Arrange
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const create = jest.fn().mockRejectedValue(new Error('db down'));

    // Act
    const result = build(create).record(
      new AuditRecorded('u1', 'TASK', 't1', 'DELETE', { title: 'A' }, null),
    );

    // Assert
    await expect(result).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledWith(expect.stringContaining('db down'));
    error.mockRestore();
  });
});
