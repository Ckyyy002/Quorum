import {
  assessmentStatus,
  indicatorsLocked,
  planRaters,
  ratingProblem,
  windowProblem,
  type RatedMember,
} from './gdpf';

const day = (ymd: string) => new Date(`${ymd}T00:00:00+07:00`);

describe('assessmentStatus and indicatorsLocked', () => {
  const a = { opensAt: day('2026-12-10'), closesAt: day('2026-12-20') };

  it('is upcoming before opening, open inside the window and closed from closesAt', () => {
    expect(assessmentStatus(a, day('2026-12-09'))).toBe('UPCOMING');
    expect(assessmentStatus(a, day('2026-12-10'))).toBe('OPEN');
    expect(assessmentStatus(a, day('2026-12-20'))).toBe('CLOSED');
  });

  it('locks indicators only while some assessment is open', () => {
    expect(indicatorsLocked([a], day('2026-12-15'))).toBe(true);
    expect(indicatorsLocked([a], day('2026-12-25'))).toBe(false);
    expect(indicatorsLocked([], day('2026-12-15'))).toBe(false);
  });
});

describe('windowProblem', () => {
  const today = day('2026-12-01');

  it('accepts a window from today on', () => {
    expect(windowProblem(today, today, today)).toBeNull();
  });

  it('refuses a start in the past and an end before the start', () => {
    expect(windowProblem(day('2026-11-30'), today, today)).toMatch(/past/);
    expect(windowProblem(day('2026-12-05'), day('2026-12-04'), today)).toMatch(/before/);
  });
});

describe('planRaters', () => {
  const m = (id: string, over: Partial<RatedMember>): RatedMember => ({
    id,
    roleGroup: 'STAFF',
    kesekjenanId: 'k1',
    departmentId: 'd1',
    biroId: null,
    ...over,
  });
  const ketua = m('ketua', { roleGroup: 'KETUA', kesekjenanId: null, departmentId: null });
  const sekjen = m('sekjen', { roleGroup: 'SEKJEN_BIDANG', departmentId: null });
  const sekjenAdm = m('adm', { roleGroup: 'SEKJEN_ADM', kesekjenanId: null, departmentId: null });
  const kadep = m('kadep', { roleGroup: 'DEPT_LEAD' });
  const kabiro = m('kabiro', { roleGroup: 'BIRO_LEAD', biroId: 'b1' });
  const wakabiro = m('wakabiro', { roleGroup: 'BIRO_LEAD', biroId: 'b1' });
  const staff1 = m('s1', { biroId: 'b1' });
  const staff2 = m('s2', { biroId: 'b1' });
  const deptStaff = m('s3', {});
  const otherStaff = m('s4', { departmentId: 'd2', kesekjenanId: 'k2' });
  const asisten = m('asisten', { departmentId: 'personalia', kesekjenanId: 'k1' });
  const plan = planRaters([
    ketua,
    sekjen,
    sekjenAdm,
    kadep,
    kabiro,
    wakabiro,
    staff1,
    staff2,
    deptStaff,
    otherStaff,
    asisten,
  ]);
  const ratersOf = (id: string, relation: string) =>
    plan
      .filter((p) => p.rateeMembershipId === id && p.relation === relation)
      .map((p) => p.raterMembershipId)
      .sort();

  it('has biro staff rated by both biro leads, their biro peers and nobody else as peer', () => {
    expect(ratersOf('s1', 'SUPERIOR')).toEqual(['kabiro', 'wakabiro']);
    expect(ratersOf('s1', 'PEER')).toEqual(['s2']);
  });

  it('has a biro lead rated by the Kadep, the co-lead and both staff as reports', () => {
    expect(ratersOf('kabiro', 'SUPERIOR')).toEqual(['kadep']);
    expect(ratersOf('kabiro', 'PEER')).toEqual(['wakabiro']);
    expect(ratersOf('kabiro', 'REPORT')).toEqual(['s1', 's2']);
  });

  it('puts staff without a biro under the Kadep, and Asisten Biro under the Sekjen Bidang', () => {
    expect(ratersOf('s3', 'SUPERIOR')).toEqual(['kadep']);
    expect(ratersOf('asisten', 'SUPERIOR')).toEqual(['sekjen']);
    expect(ratersOf('s4', 'SUPERIOR')).toEqual([]);
  });

  it('chains Kadep → Sekjen Bidang → Ketua, with the Sekjen as BPH peers', () => {
    expect(ratersOf('kadep', 'SUPERIOR')).toEqual(['sekjen']);
    expect(ratersOf('sekjen', 'SUPERIOR')).toEqual(['ketua']);
    expect(ratersOf('sekjen', 'PEER')).toEqual(['adm']);
    expect(ratersOf('ketua', 'REPORT')).toEqual(['adm', 'sekjen']);
    expect(ratersOf('ketua', 'PEER')).toEqual([]);
  });

  it('never plans anyone rating themselves', () => {
    expect(plan.some((p) => p.raterMembershipId === p.rateeMembershipId)).toBe(false);
  });
});

describe('ratingProblem', () => {
  const ok = {
    isRater: true,
    status: 'OPEN' as const,
    indicatorIds: ['i1', 'i2'],
    subjectiveIds: ['i2', 'i1'],
  };

  it('accepts the assigned rater covering every 360 indicator while open', () => {
    expect(ratingProblem(ok)).toBeNull();
  });

  it('answers 403 for someone else and 409 outside the window', () => {
    expect(ratingProblem({ ...ok, isRater: false })?.status).toBe(403);
    expect(ratingProblem({ ...ok, status: 'CLOSED' })?.status).toBe(409);
    expect(ratingProblem({ ...ok, status: 'UPCOMING' })?.status).toBe(409);
  });

  it('answers 400 for a missing, extra or repeated indicator', () => {
    expect(ratingProblem({ ...ok, indicatorIds: ['i1'] })?.status).toBe(400);
    expect(ratingProblem({ ...ok, indicatorIds: ['i1', 'i2', 'i3'] })?.status).toBe(400);
    expect(ratingProblem({ ...ok, indicatorIds: ['i1', 'i1'] })?.status).toBe(400);
    expect(ratingProblem({ ...ok, indicatorIds: ['i1', 'x'] })?.status).toBe(400);
  });
});
