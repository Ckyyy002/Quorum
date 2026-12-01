import {
  attendanceRunning,
  batchProblem,
  cancelProblem,
  decideProblem,
  deleteProblem,
  openAttendanceProblem,
  passStatus,
  quotaProblem,
  registerProblem,
  sessionProblem,
  windowProblem,
} from './program';

describe('program domain', () => {
  const now = new Date('2026-12-01T03:00:00Z');
  const hours = (n: number) => new Date(now.getTime() + n * 3_600_000);

  it('windowProblem wants the window to close after it opens', () => {
    expect(windowProblem(hours(1), hours(1))).toMatch(/after/);
    expect(windowProblem(hours(1), hours(2))).toBeNull();
  });

  it('sessionProblem refuses an inverted or finished session', () => {
    expect(sessionProblem(hours(2), hours(1), now)).toMatch(/after/);
    expect(sessionProblem(hours(-3), hours(-1), now)).toMatch(/ended/);
    expect(sessionProblem(hours(-1), hours(1), now)).toBeNull();
  });

  it('quotaProblem refuses a quota below the seats taken', () => {
    expect(quotaProblem(2, 3)).toMatch(/3 people/);
    expect(quotaProblem(3, 3)).toBeNull();
    expect(quotaProblem(null, 99)).toBeNull();
  });

  describe('batchProblem', () => {
    it('lets everyone in when no batch is targeted', () => {
      expect(batchProblem([], null)).toBeNull();
    });

    it('needs a listed batch, so an unknown batch is refused', () => {
      expect(batchProblem([2024, 2025], 2024)).toBeNull();
      expect(batchProblem([2024, 2025], 2022)).toMatch(/2024, 2025/);
      expect(batchProblem([2024], null)).toMatch(/2024/);
    });
  });

  describe('registerProblem', () => {
    const program = {
      status: 'PUBLISHED' as const,
      registrationOpensAt: hours(-1),
      registrationClosesAt: hours(24),
      quota: 2,
    };

    it('accepts inside the window with a seat left', () => {
      expect(registerProblem(program, 1, now)).toBeNull();
    });

    it('refuses a draft, a window not open yet or closed, and a full program', () => {
      expect(registerProblem({ ...program, status: 'DRAFT' }, 0, now)).toMatch(/not open/);
      expect(registerProblem({ ...program, registrationOpensAt: hours(1) }, 0, now)).toMatch(
        /not opened yet/,
      );
      expect(registerProblem({ ...program, registrationClosesAt: hours(-0.5) }, 0, now)).toMatch(
        /closed/,
      );
      expect(registerProblem(program, 2, now)).toMatch(/full/);
      expect(registerProblem({ ...program, quota: null }, 500, now)).toBeNull();
    });
  });

  it('cancelProblem allows cancelling only while the window is open', () => {
    expect(cancelProblem(hours(1), now)).toBeNull();
    expect(cancelProblem(hours(-1), now)).toMatch(/closed/);
  });

  it('deleteProblem keeps programs with registrants', () => {
    expect(deleteProblem(0)).toBeNull();
    expect(deleteProblem(1)).toMatch(/only be closed/);
  });

  it('decideProblem decides only pending registrations of a selective program', () => {
    expect(decideProblem(true, 'PENDING')).toBeNull();
    expect(decideProblem(false, 'PENDING')).toMatch(/automatically/);
    expect(decideProblem(true, 'ACCEPTED')).toMatch(/decided already/);
  });

  it('openAttendanceProblem needs a published program and the 30-minute window', () => {
    const early = 30 * 60_000;
    expect(openAttendanceProblem('PUBLISHED', hours(0.25), now, early)).toBeNull();
    expect(openAttendanceProblem('PUBLISHED', hours(2), now, early)).toMatch(/30 minutes/);
    expect(openAttendanceProblem('CLOSED', hours(0), now, early)).toMatch(/published/);
  });

  it('attendanceRunning needs open attendance on a program that is still published', () => {
    expect(attendanceRunning('PUBLISHED', true)).toBe(true);
    expect(attendanceRunning('PUBLISHED', false)).toBe(false);
    expect(attendanceRunning('CLOSED', true)).toBe(false);
  });

  describe('passStatus', () => {
    const ended = [hours(-48), hours(-24), hours(-1)];

    it('passes as soon as the threshold is reached, even before the last session', () => {
      expect(passStatus(2, [hours(-24), hours(-1), hours(24)], 60, now)).toMatchObject({
        status: 'PASSED',
        percent: 66,
      });
    });

    it('uses whole numbers, so 2 of 3 sessions meets a 66 % threshold but not 67 %', () => {
      expect(passStatus(2, ended, 66, now).status).toBe('PASSED');
      expect(passStatus(2, ended, 67, now).status).toBe('NOT_PASSED');
    });

    it('is ONGOING below the threshold while sessions remain, and with no sessions at all', () => {
      expect(passStatus(0, [hours(-1), hours(24)], 50, now).status).toBe('ONGOING');
      expect(passStatus(0, [], 50, now)).toEqual({
        attended: 0,
        total: 0,
        percent: 0,
        status: 'ONGOING',
      });
    });
  });
});
