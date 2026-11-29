import { FAILED_LOGIN_WINDOW_MS, isLockedOut, recentFailures } from './login-attempts';

describe('login attempts', () => {
  const now = 1_000_000;
  const failures = (n: number, ageMs = 1_000) => Array.from({ length: n }, () => now - ageMs);

  it('allows a login after four failures in the last minute', () => {
    expect(isLockedOut(failures(4), now)).toBe(false);
  });

  it('blocks the attempt after five failures in the last minute', () => {
    expect(isLockedOut(failures(5), now)).toBe(true);
  });

  it('forgets failures older than one minute', () => {
    // Arrange: five old failures and one recent
    const times = [...failures(5, FAILED_LOGIN_WINDOW_MS), now - 10];

    // Act + Assert
    expect(recentFailures(times, now)).toEqual([now - 10]);
    expect(isLockedOut(times, now)).toBe(false);
  });
});
