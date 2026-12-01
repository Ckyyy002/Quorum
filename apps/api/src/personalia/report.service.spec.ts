import type { EventEmitter2 } from '@nestjs/event-emitter';
import type { PolicyService } from '../policy/policy.service';
import type { ReportRepository } from './report.repository';
import { ReportService } from './report.service';

/** A guard the e2e tests cannot reach: the position rules always give a Kadep a department. */
describe('ReportService.list', () => {
  it('refuses a Dept lead without a department instead of listing every report', async () => {
    // Arrange
    const repo = { findAssessment: jest.fn().mockResolvedValue({ id: 'a1' }), reports: jest.fn() };
    const policy = {
      actorFor: jest.fn().mockResolvedValue({
        userId: 'u1',
        isAdmin: false,
        membership: { roleGroup: 'DEPT_LEAD', departmentId: null },
      }),
    };
    const service = new ReportService(
      repo as unknown as ReportRepository,
      policy as unknown as PolicyService,
      {} as EventEmitter2,
    );

    // Act
    const result = service.list('u1', 'a1', { page: 1, limit: 10 });

    // Assert
    await expect(result).rejects.toThrow('cannot see');
    expect(repo.reports).not.toHaveBeenCalled();
  });
});
