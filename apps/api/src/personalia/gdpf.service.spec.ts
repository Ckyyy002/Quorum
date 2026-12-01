import type { EventEmitter2 } from '@nestjs/event-emitter';
import type { PolicyService } from '../policy/policy.service';
import type { GdpfRepository } from './gdpf.repository';
import { GdpfService } from './gdpf.service';

/** A failure the e2e tests cannot trigger on demand. */
describe('GdpfService failures', () => {
  it('passes on a database error that is neither a duplicate nor a missing row', async () => {
    // Arrange
    const repo = {
      notClosed: jest.fn().mockResolvedValue([]),
      createSubValue: jest.fn().mockRejectedValue(new Error('db down')),
    };
    const service = new GdpfService(
      repo as unknown as GdpfRepository,
      {} as PolicyService,
      {} as EventEmitter2,
    );

    // Act
    const result = service.createSubValue({ aspect: 'HARMONIS', name: 'Kerja sama' });

    // Assert
    await expect(result).rejects.toThrow('db down');
  });
});
