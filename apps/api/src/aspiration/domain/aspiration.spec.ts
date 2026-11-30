import {
  canMove,
  countOne,
  dailyLimitReached,
  MAX_DAILY_ASPIRATIONS,
  TRACKING_CODE_PATTERN,
  trackingCode,
} from './aspiration';

describe('canMove', () => {
  it.each([
    ['RECEIVED', 'IN_PROGRESS'],
    ['RECEIVED', 'REJECTED'],
    ['IN_PROGRESS', 'FORWARDED'],
    ['IN_PROGRESS', 'RESOLVED'],
    ['IN_PROGRESS', 'REJECTED'],
    ['FORWARDED', 'RESOLVED'],
  ] as const)('allows %s → %s', (from, to) => {
    expect(canMove(from, to)).toBe(true);
  });

  it.each([
    ['RECEIVED', 'RESOLVED'],
    ['RECEIVED', 'RECEIVED'],
    ['FORWARDED', 'REJECTED'],
    ['FORWARDED', 'IN_PROGRESS'],
    ['RESOLVED', 'IN_PROGRESS'],
    ['REJECTED', 'RECEIVED'],
  ] as const)('refuses %s → %s', (from, to) => {
    expect(canMove(from, to)).toBe(false);
  });
});

describe('daily limit', () => {
  it('lets a user who sent nothing today send', () => {
    expect(dailyLimitReached(undefined, '2026-12-01')).toBe(false);
  });

  it('blocks the fourth aspiration of the same WIB day', () => {
    // Arrange
    let sent = undefined;
    for (let i = 0; i < MAX_DAILY_ASPIRATIONS; i++) sent = countOne(sent, '2026-12-01');

    // Act + Assert
    expect(sent).toEqual({ day: '2026-12-01', count: 3 });
    expect(dailyLimitReached(sent, '2026-12-01')).toBe(true);
  });

  it('starts counting again on the next day', () => {
    const yesterday = { day: '2026-12-01', count: 3 };

    expect(dailyLimitReached(yesterday, '2026-12-02')).toBe(false);
    expect(countOne(yesterday, '2026-12-02')).toEqual({ day: '2026-12-02', count: 1 });
  });
});

describe('trackingCode', () => {
  it('produces readable codes that match the published pattern and differ each time', () => {
    const codes = Array.from({ length: 50 }, trackingCode);

    for (const code of codes) expect(code).toMatch(TRACKING_CODE_PATTERN);
    expect(new Set(codes).size).toBe(codes.length);
  });
});
