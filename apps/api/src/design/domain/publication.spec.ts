import {
  documentationProblem,
  engagementProblem,
  publishProblem,
  scheduleProblem,
  waitingProblem,
} from './publication';

const now = new Date('2026-12-01T03:00:00Z');
const later = new Date('2026-12-05T03:00:00Z');

describe('publishProblem', () => {
  const ok = { isRequester: true, designStatus: 'DONE' as const, scheduledAt: later, now };

  it('lets the requester publish an approved design in the future', () => {
    expect(publishProblem(ok)).toBeNull();
  });

  it('refuses anyone but the requester with 403', () => {
    expect(publishProblem({ ...ok, isRequester: false })?.status).toBe(403);
  });

  it('refuses a design that is not approved yet with 409', () => {
    expect(publishProblem({ ...ok, designStatus: 'AWAITING_APPROVAL' })?.status).toBe(409);
  });

  it('refuses a schedule in the past with 400', () => {
    expect(publishProblem({ ...ok, scheduledAt: now })?.status).toBe(400);
  });
});

describe('scheduleProblem', () => {
  it('accepts a future time and refuses now or earlier', () => {
    expect(scheduleProblem(later, now)).toBeNull();
    expect(scheduleProblem(now, now)).toMatch(/future/);
  });
});

describe('waitingProblem and engagementProblem', () => {
  it('lets a scheduled post move but not a posted or cancelled one', () => {
    expect(waitingProblem('SCHEDULED')).toBeNull();
    expect(waitingProblem('POSTED')).toMatch(/POSTED/);
    expect(waitingProblem('CANCELLED')).toMatch(/CANCELLED/);
  });

  it('takes engagement only after posting', () => {
    expect(engagementProblem('POSTED')).toBeNull();
    expect(engagementProblem('SCHEDULED')).not.toBeNull();
  });
});

describe('documentationProblem', () => {
  const base = { hasFile: true, hasVideoLink: false, prokerId: 'p1' };

  it('accepts one photo or one video link', () => {
    expect(documentationProblem(base)).toBeNull();
    expect(documentationProblem({ ...base, hasFile: false, hasVideoLink: true })).toBeNull();
  });

  it('refuses neither or both', () => {
    expect(documentationProblem({ ...base, hasFile: false })).not.toBeNull();
    expect(documentationProblem({ ...base, hasVideoLink: true })).not.toBeNull();
  });

  it('refuses a design request of another proker', () => {
    expect(documentationProblem({ ...base, requestProkerId: 'p2' })).toMatch(/another proker/);
    expect(documentationProblem({ ...base, requestProkerId: 'p1' })).toBeNull();
  });
});
