import { batchYearProblem, decide, isMahasiswaTc, requestProblem } from './verification';

describe('decide', () => {
  it('approves or rejects a pending request', () => {
    expect(decide('PENDING', 'approve')).toBe('APPROVED');
    expect(decide('PENDING', 'reject')).toBe('REJECTED');
  });

  it('revokes only an approved verification', () => {
    expect(decide('APPROVED', 'revoke')).toBe('REVOKED');
    expect(decide('PENDING', 'revoke')).toBeNull();
  });

  it('refuses deciding a request twice', () => {
    expect(decide('APPROVED', 'approve')).toBeNull();
    expect(decide('REJECTED', 'approve')).toBeNull();
    expect(decide('REVOKED', 'reject')).toBeNull();
  });
});

describe('requestProblem', () => {
  it('lets a guest without requests, or with a rejected or revoked one, apply', () => {
    expect(requestProblem(false, null)).toBeNull();
    expect(requestProblem(false, { status: 'REJECTED' })).toBeNull();
    expect(requestProblem(false, { status: 'REVOKED' })).toBeNull();
  });

  it('refuses a functionary, a pending request and a verified user', () => {
    expect(requestProblem(true, null)).toMatch(/Functionaries/);
    expect(requestProblem(false, { status: 'PENDING' })).toMatch(/waiting/);
    expect(requestProblem(false, { status: 'APPROVED' })).toMatch(/already verified/);
  });
});

describe('isMahasiswaTc', () => {
  it('counts functionaries and approved students', () => {
    expect(isMahasiswaTc(true, false)).toBe(true);
    expect(isMahasiswaTc(false, true)).toBe(true);
    expect(isMahasiswaTc(false, false)).toBe(false);
  });
});

describe('batchYearProblem', () => {
  const now = new Date('2026-11-29T00:00:00Z');

  it('accepts 2000 up to this year', () => {
    expect(batchYearProblem(2000, now)).toBeNull();
    expect(batchYearProblem(2026, now)).toBeNull();
  });

  it('rejects earlier or future years', () => {
    expect(batchYearProblem(1999, now)).not.toBeNull();
    expect(batchYearProblem(2027, now)).not.toBeNull();
  });
});
