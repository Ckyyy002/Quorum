import {
  attendanceRecap,
  cancelProblem,
  inAudience,
  openAttendanceProblem,
  quotaProblem,
  registerProblem,
  scheduleProblem,
} from './internal-event';

const at = (iso: string) => new Date(iso);

describe('inAudience', () => {
  it('lets functionaries into every event and students only into the open one', () => {
    expect(inAudience('FUNGSIONARIS', true)).toBe(true);
    expect(inAudience('FUNGSIONARIS', false)).toBe(false);
    expect(inAudience('FUNGSIONARIS_DAN_MAHASISWA', false)).toBe(true);
  });
});

describe('scheduleProblem', () => {
  const now = at('2026-12-01T00:00:00Z');
  const ok = {
    startsAt: at('2026-12-10T10:00:00Z'),
    endsAt: at('2026-12-10T12:00:00Z'),
    registrationDeadline: at('2026-12-08T00:00:00Z'),
  };

  it('accepts a schedule in the right order', () => {
    expect(scheduleProblem(ok, now)).toBeNull();
  });

  it('refuses an end before the start, a deadline after the start, or an event that is over', () => {
    expect(scheduleProblem({ ...ok, endsAt: ok.startsAt }, now)).toMatch(/endsAt/);
    expect(
      scheduleProblem({ ...ok, registrationDeadline: at('2026-12-11T00:00:00Z') }, now),
    ).toMatch(/registrationDeadline/);
    expect(scheduleProblem(ok, at('2026-12-11T00:00:00Z'))).toMatch(/ended/);
  });
});

describe('registration', () => {
  const event = { registrationDeadline: at('2026-12-08T00:00:00Z'), quota: 2 };
  const before = at('2026-12-07T00:00:00Z');
  const after = at('2026-12-09T00:00:00Z');

  it('allows registering until the deadline while seats are left', () => {
    expect(registerProblem(event, 1, before)).toBeNull();
    expect(registerProblem({ ...event, quota: null }, 500, before)).toBeNull();
  });

  it('refuses after the deadline or when the quota is reached', () => {
    expect(registerProblem(event, 0, after)).toMatch(/closed/);
    expect(registerProblem(event, 2, before)).toMatch(/full/);
  });

  it('allows cancelling only until the deadline', () => {
    expect(cancelProblem(event.registrationDeadline, before)).toBeNull();
    expect(cancelProblem(event.registrationDeadline, after)).toMatch(/closed/);
  });

  it('refuses a quota below the people already registered', () => {
    expect(quotaProblem(3, 3)).toBeNull();
    expect(quotaProblem(null, 99)).toBeNull();
    expect(quotaProblem(2, 3)).toMatch(/3 people/);
  });
});

describe('attendanceRecap', () => {
  it('counts registered and attended per department and per batch', () => {
    const recap = attendanceRecap([
      { department: 'IA', batchYear: null, attended: true },
      { department: null, batchYear: 2024, attended: true },
      { department: null, batchYear: 2024, attended: false },
      { department: 'SRD', batchYear: 2023, attended: false },
    ]);

    expect(recap.total).toEqual({ registered: 4, attended: 2 });
    expect(recap.byDepartment).toEqual([
      { label: 'IA', registered: 1, attended: 1 },
      { label: 'SRD', registered: 1, attended: 0 },
      { label: 'Tanpa departemen', registered: 2, attended: 1 },
    ]);
    expect(recap.byBatch).toEqual([
      { label: '2023', registered: 1, attended: 0 },
      { label: '2024', registered: 2, attended: 1 },
      { label: 'Tidak diketahui', registered: 1, attended: 1 },
    ]);
  });
});

describe('openAttendanceProblem', () => {
  const startsAt = at('2026-12-10T10:00:00Z');
  const early = 30 * 60 * 1000;

  it('opens a published event from 30 minutes before it starts', () => {
    expect(
      openAttendanceProblem({ status: 'PUBLISHED', startsAt }, at('2026-12-10T09:30:00Z'), early),
    ).toBeNull();
    expect(
      openAttendanceProblem({ status: 'PUBLISHED', startsAt }, at('2026-12-10T09:29:00Z'), early),
    ).toMatch(/30 minutes/);
  });

  it('never opens a draft', () => {
    expect(openAttendanceProblem({ status: 'DRAFT', startsAt }, startsAt, early)).toMatch(
      /Publish/,
    );
  });
});
