import type { EventEmitter2 } from '@nestjs/event-emitter';
import type { PolicyService } from '../policy/policy.service';
import type { ProgramRepository } from './program.repository';
import { ProgramService } from './program.service';

/** The race the e2e tests cannot trigger on demand: another SRD member decided the registration first. */
describe('ProgramService lost races', () => {
  it('answers 409 and emails nobody when the registration was decided meanwhile', async () => {
    // Arrange
    const events = { emit: jest.fn() };
    const repo = {
      findRegistrationState: jest.fn().mockResolvedValue({
        status: 'PENDING',
        programId: 'p1',
        program: { name: 'Kelas Data', selective: true },
        user: { id: 'u2', name: 'Mahasiswa', email: 'm@x.test' },
      }),
      decide: jest.fn().mockResolvedValue(false),
    };
    const service = new ProgramService(
      repo as unknown as ProgramRepository,
      {} as PolicyService,
      events as unknown as EventEmitter2,
    );

    // Act
    const result = service.decide('r1', { status: 'ACCEPTED' });

    // Assert
    await expect(result).rejects.toThrow('decided already');
    expect(events.emit).not.toHaveBeenCalled();
  });
});
