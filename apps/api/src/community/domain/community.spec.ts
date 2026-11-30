import { eventPhase, phaseRange, scheduleProblem } from './community';

describe('eventPhase', () => {
  const endsAt = new Date('2026-12-10T12:00:00Z');

  it('is UPCOMING (including while it runs) until the event ends', () => {
    expect(eventPhase(endsAt, new Date('2026-12-10T11:59:00Z'))).toBe('UPCOMING');
  });

  it('is PAST from the moment it ends', () => {
    expect(eventPhase(endsAt, endsAt)).toBe('PAST');
  });

  it('agrees with phaseRange on the boundary', () => {
    const now = endsAt;
    expect(phaseRange('PAST', now)).toEqual({ lte: now });
    expect(phaseRange('UPCOMING', now)).toEqual({ gt: now });
  });
});

describe('scheduleProblem', () => {
  const now = new Date('2026-12-01T00:00:00Z');
  const start = new Date('2026-12-05T10:00:00Z');

  it('accepts an event that ends after it starts and has not ended', () => {
    expect(scheduleProblem(start, new Date('2026-12-05T12:00:00Z'), now)).toBeNull();
  });

  it('refuses an end at or before the start', () => {
    expect(scheduleProblem(start, start, now)).toMatch(/after startsAt/);
  });

  it('refuses an event that is already over', () => {
    const later = new Date('2026-12-06T00:00:00Z');
    expect(scheduleProblem(start, new Date('2026-12-05T12:00:00Z'), later)).toMatch(/ended/);
  });
});
