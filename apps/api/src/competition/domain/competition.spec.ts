import { wibDay } from '../../common/wib';
import { competitionStatus, deadlineProblem, statusRange } from './competition';

describe('competitionStatus', () => {
  const deadline = wibDay('2026-12-10');

  it('is OPEN until the deadline day ends in WIB', () => {
    // 23:59 WIB on the deadline day is 16:59 UTC.
    expect(competitionStatus(deadline, new Date('2026-12-10T16:59:00Z'))).toBe('OPEN');
  });

  it('is CLOSED from 00:00 WIB the next day', () => {
    expect(competitionStatus(deadline, new Date('2026-12-10T17:00:00Z'))).toBe('CLOSED');
  });
});

describe('statusRange', () => {
  // 01:00 WIB on 11 Dec: "today" in WIB is the 11th even though it is still the 10th in UTC.
  const now = new Date('2026-12-10T18:00:00Z');

  it('matches deadlines from today (WIB) for OPEN and before today for CLOSED', () => {
    expect(statusRange('OPEN', now)).toEqual({ gte: wibDay('2026-12-11') });
    expect(statusRange('CLOSED', now)).toEqual({ lt: wibDay('2026-12-11') });
  });

  it('agrees with competitionStatus on both sides of the boundary', () => {
    const { gte } = statusRange('OPEN', now);
    expect(competitionStatus(wibDay('2026-12-11'), now)).toBe('OPEN');
    expect(competitionStatus(wibDay('2026-12-10'), now)).toBe('CLOSED');
    expect(wibDay('2026-12-10') < (gte as Date)).toBe(true);
  });
});

describe('deadlineProblem', () => {
  it('accepts today and later, refuses a day that has ended', () => {
    const now = new Date('2026-12-10T05:00:00Z');

    expect(deadlineProblem(wibDay('2026-12-10'), now)).toBeNull();
    expect(deadlineProblem(wibDay('2026-12-09'), now)).toMatch(/passed/);
  });
});
