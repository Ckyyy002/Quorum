import { wibDay } from '../../common/wib';
import { clashDays, rangeProblem } from './calendar';

describe('rangeProblem', () => {
  it('accepts a single day and a six-week month view', () => {
    expect(rangeProblem(wibDay('2026-12-01'), wibDay('2026-12-01'))).toBeNull();
    expect(rangeProblem(wibDay('2026-11-30'), wibDay('2027-01-10'))).toBeNull();
  });

  it('rejects to before from', () => {
    expect(rangeProblem(wibDay('2026-12-02'), wibDay('2026-12-01'))).toMatch(/before/);
  });

  it('rejects a range longer than 42 days', () => {
    expect(rangeProblem(wibDay('2026-11-30'), wibDay('2027-01-11'))).toMatch(/42 days/);
  });
});

describe('clashDays', () => {
  it('flags a day with two proker events', () => {
    // Arrange
    const days = [wibDay('2026-12-05'), wibDay('2026-12-01'), wibDay('2026-12-05')];

    // Act
    const clashes = clashDays(days);

    // Assert
    expect(clashes).toEqual([wibDay('2026-12-05')]);
  });

  it('ignores a day with one proker and returns clash days in order', () => {
    const days = ['2026-12-09', '2026-12-01', '2026-12-09', '2026-12-03', '2026-12-01'].map(wibDay);

    expect(clashDays(days)).toEqual([wibDay('2026-12-01'), wibDay('2026-12-09')]);
  });
});
