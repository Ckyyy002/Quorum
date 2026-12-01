import { wibDay } from '../../common/wib';
import {
  decideProblem,
  disburseProblem,
  donateProblem,
  periodProblem,
  publicName,
  transferProblem,
  transparency,
} from './donation';

describe('donation domain', () => {
  const now = new Date('2026-12-10T03:00:00Z'); // 10:00 WIB

  it('periodProblem allows a one-day drive but not an inverted one', () => {
    expect(periodProblem(wibDay('2026-12-10'), wibDay('2026-12-10'))).toBeNull();
    expect(periodProblem(wibDay('2026-12-10'), wibDay('2026-12-09'))).toMatch(/before/);
  });

  describe('donateProblem', () => {
    const drive = {
      status: 'OPEN' as const,
      startsOn: wibDay('2026-12-01'),
      endsOn: wibDay('2026-12-10'),
    };

    it('accepts on any day of the period, the last day included', () => {
      expect(donateProblem(drive, now)).toBeNull();
    });

    it('refuses a closed drive, one not started, and one whose last day is over', () => {
      expect(donateProblem({ ...drive, status: 'CLOSED' }, now)).toMatch(/closed/);
      expect(donateProblem({ ...drive, startsOn: wibDay('2026-12-11') }, now)).toMatch(
        /not started/,
      );
      expect(donateProblem({ ...drive, endsOn: wibDay('2026-12-09') }, now)).toMatch(/ended/);
    });
  });

  it('transferProblem refuses a transfer dated after now', () => {
    expect(transferProblem(wibDay('2026-12-10'), now)).toBeNull();
    expect(transferProblem(wibDay('2026-12-11'), now)).toMatch(/future/);
  });

  describe('decideProblem', () => {
    it('verifies a pending donation without a reason', () => {
      expect(decideProblem('PENDING', 'VERIFIED')).toBeNull();
    });

    it('needs a 10-character reason to reject (400)', () => {
      expect(decideProblem('PENDING', 'REJECTED', 'buram')).toMatchObject({ status: 400 });
      expect(decideProblem('PENDING', 'REJECTED', 'Bukti transfer buram')).toBeNull();
    });

    it('decides a donation only once (409)', () => {
      expect(decideProblem('VERIFIED', 'REJECTED', 'Bukti transfer buram')).toMatchObject({
        status: 409,
      });
    });
  });

  it('disburseProblem keeps the total paid out within the verified donations', () => {
    expect(disburseProblem(1_000_000, 600_000, 400_000)).toBeNull();
    expect(disburseProblem(1_000_000, 600_000, 400_001)).toMatch(/Rp 400000/);
  });

  it('transparency reports collected vs target and the balance', () => {
    expect(transparency({ target: 2_000_000, verified: 500_000, disbursed: 200_000 })).toEqual({
      target: 2_000_000,
      collected: 500_000,
      percent: 25,
      disbursed: 200_000,
      balance: 300_000,
    });
    expect(transparency({ target: 100, verified: 250, disbursed: 0 }).percent).toBe(100);
  });

  it('publicName never names an anonymous donor', () => {
    expect(publicName({ anonymous: true, displayName: 'Budi' })).toBe('Anonim');
    expect(publicName({ anonymous: false, displayName: null })).toBe('Anonim');
    expect(publicName({ anonymous: false, displayName: 'Budi' })).toBe('Budi');
  });
});
